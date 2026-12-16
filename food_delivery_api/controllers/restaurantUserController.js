const db = require("../config/db").promise();

const ACCESS_ROLES = new Set(["OWNER", "MANAGER"]);

function isAdmin(req, res) {
    if (req.user && req.user.role === "admin") {
        return true;
    }

    res.status(req.user ? 403 : 401).json({
        success: false,
        message: req.user ? "Admin access is required" : "Authentication is required"
    });
    return false;
}

function parseId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const createRestaurantUser = async (req, res) => {
    if (!isAdmin(req, res)) {
        return;
    }

    const body = req.body || {};
    const userId = parseId(body.user_id);
    const restaurantId = parseId(body.restaurant_id);
    const accessRole = body.access_role;
    if (!userId || !restaurantId || !ACCESS_ROLES.has(accessRole)) {
        return res.status(400).json({
            success: false,
            message: "Valid user_id, restaurant_id and OWNER/MANAGER access_role are required"
        });
    }

    try {
        const [[users], [restaurants]] = await Promise.all([
            db.query("SELECT id FROM users WHERE id = ?", [userId]),
            db.query("SELECT id FROM restaurants WHERE id = ?", [restaurantId])
        ]);
        if (users.length === 0 || restaurants.length === 0) {
            return res.status(404).json({
                success: false,
                message: users.length === 0 ? "User not found" : "Restaurant not found"
            });
        }

        const [result] = await db.query(
            `INSERT INTO restaurant_users
                (user_id, restaurant_id, access_role, is_active, created_by)
             VALUES (?, ?, ?, TRUE, ?)`,
            [userId, restaurantId, accessRole, Number(req.user.id)]
        );

        return res.status(201).json({
            success: true,
            message: "Restaurant access created",
            restaurant_user_id: result.insertId
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "A mapping already exists; update or reactivate it instead"
            });
        }
        console.error("Create restaurant-user mapping failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not create restaurant access"
        });
    }
};

const updateRestaurantUser = async (req, res) => {
    if (!isAdmin(req, res)) {
        return;
    }

    const mappingId = parseId(req.params.id);
    if (!mappingId) {
        return res.status(400).json({
            success: false,
            message: "A valid mapping ID is required"
        });
    }

    const body = req.body || {};
    const updates = [];
    const values = [];
    if (body.access_role !== undefined) {
        if (!ACCESS_ROLES.has(body.access_role)) {
            return res.status(400).json({
                success: false,
                message: "access_role must be OWNER or MANAGER"
            });
        }
        updates.push("access_role = ?");
        values.push(body.access_role);
    }
    if (body.is_active !== undefined) {
        if (typeof body.is_active !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "is_active must be a boolean"
            });
        }
        updates.push("is_active = ?");
        values.push(body.is_active);
    }
    if (updates.length === 0) {
        return res.status(400).json({
            success: false,
            message: "access_role or is_active is required"
        });
    }

    try {
        const [result] = await db.query(
            `UPDATE restaurant_users
             SET ${updates.join(", ")}
             WHERE id = ?`,
            [...values, mappingId]
        );
        if (result.affectedRows === 0) {
            const [rows] = await db.query(
                "SELECT id FROM restaurant_users WHERE id = ?",
                [mappingId]
            );
            if (rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Restaurant-user mapping not found"
                });
            }
        }

        return res.status(200).json({
            success: true,
            message: "Restaurant access updated"
        });
    } catch (error) {
        console.error("Update restaurant-user mapping failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not update restaurant access"
        });
    }
};

const deactivateRestaurantUser = async (req, res) => {
    if (!isAdmin(req, res)) {
        return;
    }

    const mappingId = parseId(req.params.id);
    if (!mappingId) {
        return res.status(400).json({
            success: false,
            message: "A valid mapping ID is required"
        });
    }

    try {
        const [result] = await db.query(
            `UPDATE restaurant_users
             SET is_active = FALSE
             WHERE id = ? AND is_active = TRUE`,
            [mappingId]
        );
        if (result.affectedRows === 0) {
            const [rows] = await db.query(
                "SELECT id FROM restaurant_users WHERE id = ?",
                [mappingId]
            );
            if (rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "Restaurant-user mapping not found"
                });
            }
        }

        return res.status(200).json({
            success: true,
            message: "Restaurant access deactivated"
        });
    } catch (error) {
        console.error("Deactivate restaurant-user mapping failed:", error);
        return res.status(500).json({
            success: false,
            message: "Could not deactivate restaurant access"
        });
    }
};

module.exports = {
    createRestaurantUser,
    updateRestaurantUser,
    deactivateRestaurantUser
};
