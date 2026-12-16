const test = require("node:test");
const assert = require("node:assert/strict");
const { createCheckoutService } = require("../services/checkoutService");

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

class FakeDatabase {
    constructor({ failOn, cartItems, commissionRows } = {}) {
        this.failOn = failOn;
        this.commissionRows = commissionRows || [{
            percentage: "5.00",
            fixed_fee: "5.00"
        }];
        this.state = {
            orders: [],
            items: [],
            suborders: [],
            payments: [],
            cart: cartItems || [{
                food_id: 12,
                quantity: 1,
                restaurant_id: 3,
                name: "Test meal",
                price: "100.00",
                is_available: 1
            }],
            nextOrderId: 1,
            nextPaymentId: 1
        };
        this.workingState = null;
        this.rollbackCount = 0;
    }

    get currentState() {
        return this.workingState || this.state;
    }

    async getConnection() {
        const database = this;
        return {
            async beginTransaction() {
                database.workingState = clone(database.state);
            },
            async commit() {
                database.state = database.workingState;
                database.workingState = null;
            },
            async rollback() {
                database.workingState = null;
                database.rollbackCount += 1;
            },
            release() {},
            async query(sql, params) {
                if (database.failOn && sql.includes(database.failOn)) {
                    throw new Error(`Injected failure at ${database.failOn}`);
                }

                const state = database.currentState;
                if (sql.includes("payments.checkout_idempotency_key")) {
                    const payment = state.payments.find((row) =>
                        row.user_id === params[0] &&
                        row.checkout_idempotency_key === params[1]
                    );
                    if (!payment) {
                        return [[], []];
                    }
                    const order = state.orders.find((row) => row.id === payment.order_id);
                    return [[{
                        payment_id: payment.id,
                        order_id: payment.order_id,
                        payment_method: payment.payment_method,
                        amount: payment.amount,
                        currency: payment.currency,
                        gateway_order_id: payment.gateway_order_id,
                        gateway_order_creation_status: payment.gateway_order_creation_status,
                        address_id: order.address_id,
                        total_amount: order.total_amount,
                        delivery_fee: order.delivery_fee,
                        tax_amount: order.tax_amount,
                        discount_amount: order.discount_amount
                    }], []];
                }
                if (sql.includes("FROM restaurant_suborders")) {
                    return [
                        state.suborders.filter((row) => row.parent_order_id === params[0]),
                        []
                    ];
                }
                if (sql.includes("FROM addresses")) {
                    return [[{ id: params[0] }], []];
                }
                if (sql.includes("FROM cart")) {
                    return [clone(state.cart), []];
                }
                if (sql.includes("FROM commissions")) {
                    return [clone(database.commissionRows), []];
                }
                if (sql.includes("INSERT INTO orders")) {
                    const id = state.nextOrderId++;
                    state.orders.push({
                        id,
                        user_id: params[0],
                        address_id: params[1],
                        total_amount: params[2],
                        delivery_fee: params[3],
                        tax_amount: params[4],
                        discount_amount: params[5]
                    });
                    return [{ insertId: id }, []];
                }
                if (sql.includes("INSERT INTO order_items")) {
                    state.items.push(...clone(params[0]));
                    return [{ affectedRows: params[0].length }, []];
                }
                if (sql.includes("INSERT INTO restaurant_suborders")) {
                    state.suborders.push(...params[0].map((row) => ({
                        parent_order_id: row[0],
                        restaurant_id: row[1],
                        food_subtotal: row[2],
                        commission_percentage: row[3],
                        fixed_fee: row[4],
                        commission_amount: row[5],
                        restaurant_amount: row[6],
                        discount_amount_paise: row[7],
                        delivery_fee_paise: row[8],
                        tax_amount_paise: row[9],
                        refundable_amount_paise: row[10],
                        status: "Pending"
                    })));
                    return [{ affectedRows: params[0].length }, []];
                }
                if (sql.includes("INSERT INTO payments")) {
                    const id = state.nextPaymentId++;
                    state.payments.push({
                        id,
                        user_id: params[0],
                        order_id: params[1],
                        payment_method: params[2],
                        amount: params[3],
                        gateway_order_id: null,
                        gateway_order_creation_status: params[5],
                        checkout_idempotency_key: params[6],
                        currency: "INR"
                    });
                    return [{ insertId: id }, []];
                }
                if (sql.includes("DELETE FROM cart")) {
                    state.cart = [];
                    return [{ affectedRows: 1 }, []];
                }
                if (sql.includes("INSERT INTO order_status_events")) {
                    return [{ insertId: 1 }, []];
                }
                throw new Error(`Unexpected query: ${sql}`);
            }
        };
    }

    async query(sql, params) {
        const payment = this.state.payments.find((row) => row.id === params[1]);
        if (sql.includes("gateway_order_id = ?")) {
            if (!payment || payment.gateway_order_creation_status !== "CREATING") {
                return [{ affectedRows: 0 }, []];
            }
            payment.gateway_order_id = params[0];
            payment.gateway_order_creation_status = "CREATED";
            return [{ affectedRows: 1 }, []];
        }
        if (sql.includes("gateway_order_creation_status = 'FAILED'")) {
            if (payment) {
                payment.gateway_order_creation_status = "FAILED";
            }
            return [{ affectedRows: payment ? 1 : 0 }, []];
        }
        throw new Error(`Unexpected pool query: ${sql}`);
    }
}

function createHarness(options = {}) {
    const db = new FakeDatabase(options);
    const razorpayCalls = [];
    const razorpay = {
        orders: {
            async create(order) {
                razorpayCalls.push({
                    request: order,
                    committedOrderCount: db.state.orders.length
                });
                return {
                    id: "order_gateway_1",
                    amount: order.amount,
                    currency: order.currency
                };
            }
        }
    };
    const service = createCheckoutService({
        db,
        razorpay,
        deliveryFeePaise: options.deliveryFeePaise || 0,
        taxRatePercent: options.taxRatePercent || 0
    });

    return { db, razorpayCalls, service };
}

test("rolls back checkout records before any Razorpay order is created", async () => {
    const { db, razorpayCalls, service } = createHarness({
        failOn: "INSERT INTO payments"
    });

    await assert.rejects(
        service.createCheckout({
            userId: 9,
            addressId: 7,
            paymentMethod: "Razorpay",
            idempotencyKey: "checkout-rollback-01"
        }),
        /Injected failure/
    );

    assert.equal(db.rollbackCount, 1);
    assert.equal(db.state.orders.length, 0);
    assert.equal(db.state.items.length, 0);
    assert.equal(db.state.suborders.length, 0);
    assert.equal(db.state.payments.length, 0);
    assert.equal(db.state.cart.length, 1);
    assert.equal(razorpayCalls.length, 0);
});

test("rejects an oversized checkout before inserting records or calling Razorpay", async () => {
    const { db, razorpayCalls, service } = createHarness({
        cartItems: [{
            food_id: 12,
            quantity: 1,
            restaurant_id: 3,
            name: "Test meal",
            price: "100000000.00",
            is_available: 1
        }]
    });

    await assert.rejects(
        service.createCheckout({
            userId: 9,
            addressId: 7,
            paymentMethod: "Razorpay",
            idempotencyKey: "checkout-limit-01"
        }),
        (error) => error.code === "AMOUNT_EXCEEDS_DECIMAL_LIMIT"
    );

    assert.equal(db.state.orders.length, 0);
    assert.equal(db.state.payments.length, 0);
    assert.equal(razorpayCalls.length, 0);
});

test("returns the original Razorpay checkout on an idempotent retry", async () => {
    const { db, razorpayCalls, service } = createHarness();
    const request = {
        userId: 9,
        addressId: 7,
        paymentMethod: "Razorpay",
        idempotencyKey: "checkout-retry-001"
    };

    const first = await service.createCheckout(request);
    const retry = await service.createCheckout(request);

    assert.equal(db.state.orders.length, 1);
    assert.equal(db.state.payments.length, 1);
    assert.equal(razorpayCalls.length, 1);
    assert.equal(razorpayCalls[0].committedOrderCount, 1);
    assert.equal(retry.alreadyProcessed, true);
    assert.equal(retry.orderId, first.orderId);
    assert.deepEqual(retry.gatewayOrder, { id: first.gatewayOrder.id });
    assert.equal(retry.totalPaise, first.totalPaise);
    assert.deepEqual(retry.restaurantSuborders, first.restaurantSuborders);
});

test("rejects reuse of an idempotency key for another checkout intent", async () => {
    const { service } = createHarness();
    const request = {
        userId: 9,
        addressId: 7,
        paymentMethod: "COD",
        idempotencyKey: "checkout-intent-01"
    };

    await service.createCheckout(request);
    await assert.rejects(
        service.createCheckout({ ...request, paymentMethod: "Razorpay" }),
        (error) => error.status === 409
    );
});

test("returns the original COD checkout on an idempotent retry", async () => {
    const { db, razorpayCalls, service } = createHarness();
    const request = {
        userId: 9,
        addressId: 7,
        paymentMethod: "COD",
        idempotencyKey: "checkout-cod-0001"
    };

    const first = await service.createCheckout(request);
    const retry = await service.createCheckout(request);

    assert.equal(db.state.orders.length, 1);
    assert.equal(db.state.payments.length, 1);
    assert.equal(razorpayCalls.length, 0);
    assert.equal(retry.alreadyProcessed, true);
    assert.equal(retry.orderId, first.orderId);
    assert.equal(retry.totalPaise, first.totalPaise);
    assert.deepEqual(retry.restaurantSuborders, first.restaurantSuborders);
});

test("persists exact per-restaurant discount, delivery, tax, and refundable paise", async () => {
    const { db, service } = createHarness({
        deliveryFeePaise: 101,
        taxRatePercent: 10,
        cartItems: [
            {
                food_id: 12,
                quantity: 1,
                restaurant_id: 3,
                name: "First meal",
                price: "100.00",
                is_available: 1
            },
            {
                food_id: 13,
                quantity: 1,
                restaurant_id: 4,
                name: "Second meal",
                price: "50.00",
                is_available: 1
            }
        ]
    });

    await service.createCheckout({
        userId: 9,
        addressId: 7,
        paymentMethod: "COD",
        idempotencyKey: "checkout-allocation-01",
        discountPaise: 100
    });

    const suborders = db.state.suborders;
    assert.deepEqual(
        suborders.map((suborder) => [
            suborder.discount_amount_paise,
            suborder.delivery_fee_paise,
            suborder.tax_amount_paise,
            suborder.refundable_amount_paise
        ]),
        [
            [67, 67, 993, 10993],
            [33, 34, 497, 5498]
        ]
    );
    assert.equal(
        suborders.reduce((sum, suborder) => sum + suborder.refundable_amount_paise, 0),
        16491
    );
});

test("refuses checkout when commission settings differ from 5% plus five rupees", async () => {
    const { db, service, razorpayCalls } = createHarness({
        commissionRows: [{ percentage: "5.00", fixed_fee: "4.99" }]
    });

    await assert.rejects(
        service.createCheckout({
            userId: 9,
            addressId: 7,
            paymentMethod: "Razorpay",
            idempotencyKey: "checkout-commission-01"
        }),
        (error) => error.status === 503 &&
            /5% plus ₹5/.test(error.message)
    );

    assert.equal(db.rollbackCount, 1);
    assert.equal(db.state.orders.length, 0);
    assert.equal(razorpayCalls.length, 0);
});
