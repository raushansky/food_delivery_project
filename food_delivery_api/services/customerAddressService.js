function addressError(message, status = 400) {
    return Object.assign(new Error(message), { status });
}

function validateAddress(input) {
    const body = input || {};
    const fields = ["name", "phone", "address", "city", "state", "pincode"];
    const values = {};
    for (const field of fields) {
        const value = body[field];
        if (typeof value !== "string" || !value.trim() ||
            value.trim().length > (field === "address" ? 1000 : 150)) {
            throw addressError(`${field} is required and must be valid`);
        }
        values[field] = value.trim();
    }
    if (!/^[+0-9()\-\s]{7,20}$/.test(values.phone) ||
        !/^[A-Za-z0-9 -]{3,10}$/.test(values.pincode)) {
        throw addressError("A valid phone number and pincode are required");
    }
    const addressType = body.address_type === undefined
        ? "Home"
        : body.address_type;
    if (typeof addressType !== "string" ||
        !["Home", "Work", "Other"].includes(addressType)) {
        throw addressError("address_type must be Home, Work, or Other");
    }
    if (body.is_default !== undefined &&
        typeof body.is_default !== "boolean") {
        throw addressError("is_default must be a boolean");
    }
    return { ...values, address_type: addressType };
}

function parseId(value, name) {
    const parsed = typeof value === "number" ? value :
        typeof value === "string" && /^\d+$/.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        throw addressError(`${name} must be a positive integer`);
    }
    return parsed;
}

function createCustomerAddressService({ db }) {
    if (!db || typeof db.getConnection !== "function" ||
        typeof db.query !== "function") {
        throw new TypeError("Customer address service requires a promise database pool");
    }

    async function inTransaction(work) {
        const connection = await db.getConnection();
        let started = false;
        try {
            await connection.beginTransaction();
            started = true;
            const result = await work(connection);
            await connection.commit();
            started = false;
            return result;
        } catch (error) {
            if (started) {
                await connection.rollback();
            }
            throw error;
        } finally {
            connection.release();
        }
    }

    async function list(userId) {
        const [rows] = await db.query(
            `SELECT id, user_id, name, phone, address, city, state, pincode,
                    address_type, is_default, created_at
             FROM addresses
             WHERE user_id = ?
             ORDER BY is_default DESC, id DESC`,
            [parseId(userId, "user_id")]
        );
        return rows;
    }

    async function get(userId, addressId) {
        const [rows] = await db.query(
            `SELECT id, user_id, name, phone, address, city, state, pincode,
                    address_type, is_default, created_at
             FROM addresses
             WHERE id = ? AND user_id = ?`,
            [parseId(addressId, "address_id"), parseId(userId, "user_id")]
        );
        return rows[0] || null;
    }

    async function add(userId, input) {
        const ownerId = parseId(userId, "user_id");
        const address = validateAddress(input);
        return inTransaction(async (connection) => {
            const [users] = await connection.query(
                "SELECT id FROM users WHERE id = ? FOR UPDATE",
                [ownerId]
            );
            if (!users.length) {
                throw addressError("User not found", 404);
            }
            const [existing] = await connection.query(
                "SELECT id FROM addresses WHERE user_id = ? FOR UPDATE",
                [ownerId]
            );
            const makeDefault = input.is_default === true || existing.length === 0;
            if (makeDefault) {
                await connection.query(
                    "UPDATE addresses SET is_default = 0 WHERE user_id = ?",
                    [ownerId]
                );
            }
            const [result] = await connection.query(
                `INSERT INTO addresses
                    (user_id, name, phone, address, city, state, pincode,
                     address_type, is_default)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    ownerId,
                    address.name,
                    address.phone,
                    address.address,
                    address.city,
                    address.state,
                    address.pincode,
                    address.address_type,
                    makeDefault ? 1 : 0
                ]
            );
            return { id: result.insertId, is_default: makeDefault };
        });
    }

    async function update(userId, addressId, input) {
        const ownerId = parseId(userId, "user_id");
        const id = parseId(addressId, "address_id");
        const address = validateAddress(input);
        return inTransaction(async (connection) => {
            await connection.query(
                "SELECT id FROM users WHERE id = ? FOR UPDATE",
                [ownerId]
            );
            const [rows] = await connection.query(
                `SELECT id, is_default FROM addresses
                 WHERE id = ? AND user_id = ? FOR UPDATE`,
                [id, ownerId]
            );
            if (!rows.length) {
                throw addressError("Address not found", 404);
            }
            const [usedByOrders] = await connection.query(
                "SELECT id FROM orders WHERE address_id = ? LIMIT 1 FOR UPDATE",
                [id]
            );
            if (usedByOrders.length) {
                throw addressError(
                    "Address is used by an existing order; add a new address instead",
                    409
                );
            }
            const wasDefault = Number(rows[0].is_default) === 1;
            const makeDefault = input.is_default === true ||
                (input.is_default === undefined && wasDefault);
            if (makeDefault) {
                await connection.query(
                    "UPDATE addresses SET is_default = 0 WHERE user_id = ?",
                    [ownerId]
                );
            }
            await connection.query(
                `UPDATE addresses
                 SET name = ?, phone = ?, address = ?, city = ?, state = ?,
                     pincode = ?, address_type = ?, is_default = ?
                 WHERE id = ? AND user_id = ?`,
                [
                    address.name,
                    address.phone,
                    address.address,
                    address.city,
                    address.state,
                    address.pincode,
                    address.address_type,
                    makeDefault ? 1 : 0,
                    id,
                    ownerId
                ]
            );
            if (wasDefault && !makeDefault) {
                const [next] = await connection.query(
                    `SELECT id FROM addresses
                     WHERE user_id = ? AND id <> ?
                     ORDER BY id ASC LIMIT 1 FOR UPDATE`,
                    [ownerId, id]
                );
                if (next.length) {
                    await connection.query(
                        "UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?",
                        [next[0].id, ownerId]
                    );
                }
            }
            return { id, is_default: makeDefault };
        });
    }

    async function setDefault(userId, addressId) {
        const ownerId = parseId(userId, "user_id");
        const id = parseId(addressId, "address_id");
        return inTransaction(async (connection) => {
            await connection.query(
                "SELECT id FROM users WHERE id = ? FOR UPDATE",
                [ownerId]
            );
            const [rows] = await connection.query(
                "SELECT id FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE",
                [id, ownerId]
            );
            if (!rows.length) {
                throw addressError("Address not found", 404);
            }
            await connection.query(
                "UPDATE addresses SET is_default = 0 WHERE user_id = ?",
                [ownerId]
            );
            await connection.query(
                "UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?",
                [id, ownerId]
            );
            return { id, is_default: true };
        });
    }

    async function remove(userId, addressId) {
        const ownerId = parseId(userId, "user_id");
        const id = parseId(addressId, "address_id");
        return inTransaction(async (connection) => {
            await connection.query(
                "SELECT id FROM users WHERE id = ? FOR UPDATE",
                [ownerId]
            );
            const [rows] = await connection.query(
                `SELECT id, is_default FROM addresses
                 WHERE id = ? AND user_id = ? FOR UPDATE`,
                [id, ownerId]
            );
            if (!rows.length) {
                throw addressError("Address not found", 404);
            }
            const [usedByOrders] = await connection.query(
                "SELECT id FROM orders WHERE address_id = ? LIMIT 1 FOR UPDATE",
                [id]
            );
            if (usedByOrders.length) {
                throw addressError(
                    "Address is used by an existing order and cannot be deleted",
                    409
                );
            }
            await connection.query(
                "DELETE FROM addresses WHERE id = ? AND user_id = ?",
                [id, ownerId]
            );
            if (Number(rows[0].is_default) === 1) {
                const [next] = await connection.query(
                    `SELECT id FROM addresses
                     WHERE user_id = ?
                     ORDER BY id ASC LIMIT 1 FOR UPDATE`,
                    [ownerId]
                );
                if (next.length) {
                    await connection.query(
                        "UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?",
                        [next[0].id, ownerId]
                    );
                }
            }
        });
    }

    return { add, get, list, remove, setDefault, update };
}

module.exports = {
    createCustomerAddressService,
    validateAddress
};
