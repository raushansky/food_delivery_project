const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

function loadController(modulePath, mockDb) {
    const resolvedPath = require.resolve(modulePath);
    delete require.cache[resolvedPath];
    const originalLoad = Module._load;
    Module._load = function loadWithDbMock(request, parent, isMain) {
        if (parent && parent.filename === resolvedPath &&
            request === "../config/db") {
            return { promise: () => mockDb };
        }
        return originalLoad.call(this, request, parent, isMain);
    };

    try {
        return require(resolvedPath);
    } finally {
        Module._load = originalLoad;
    }
}

function makeResponse() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

test("restaurant earnings include only scoped, delivered, unpaid split balances", async () => {
    let queryText;
    let queryParams;
    const mockDb = {
        async getConnection() {
            throw new Error("No settlement transaction expected");
        },
        async query(sql, params) {
            queryText = sql;
            queryParams = params;
            return [[{
                delivered_suborders: 1,
                gross_food_sales_paise: "10000",
                commission_total_paise: "1000",
                refund_adjustment_paise: "0",
                delivery_fee_paise: "0",
                tax_amount_paise: "0",
                discount_amount_paise: "0",
                available_earnings_paise: "9000",
                gross_food_sales: "100.00",
                commission_total: "10.00",
                estimated_restaurant_earnings: "90.00"
            }]];
        }
    };
    const controller = loadController(
        "../controllers/restaurantController",
        mockDb
    );
    const res = makeResponse();

    await controller.getRestaurantEarnings({
        authorizedRestaurantId: 14
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(queryParams[0], 14);
    assert.match(queryText, /suborders\.status = 'Delivered'/);
    assert.match(queryText, /splits\.status = 'AVAILABLE'/);
    assert.match(queryText, /settlements\.settlement_status/);
    assert.equal(res.body.earnings.available_earnings_paise, "9000");
    assert.equal(res.body.settlement_operations_enabled, true);
    assert.equal(res.body.transfers_enabled, false);
});

test("admin split summary is read-only and reports available paise by restaurant/status", async () => {
    let queryText;
    const mockDb = {
        async query(sql) {
            queryText = sql;
            return [[{
                restaurant_id: 14,
                restaurant_name: "Test Restaurant",
                status: "AVAILABLE",
                split_count: 1,
                gross_amount_paise: "10000",
                commission_amount_paise: "1000",
                net_amount_paise: "9000",
                refund_adjustment_paise: "0",
                discount_amount_paise: "0",
                delivery_fee_paise: "0",
                tax_amount_paise: "0",
                available_earnings_paise: "9000"
            }]];
        }
    };
    const controller = loadController(
        "../controllers/adminController",
        mockDb
    );
    const res = makeResponse();

    await controller.getPaymentSplitSummary({}, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.split_summary[0].available_earnings_paise, "9000");
    assert.match(queryText, /splits\.status = 'AVAILABLE'/);
    assert.match(queryText, /suborders\.status = 'Delivered'/);
    assert.match(queryText, /settlements\.settlement_status/);
    assert.match(queryText, /payments\.status = 'Paid'/);
    assert.equal(res.body.settlement_simulation_enabled, true);
    assert.equal(res.body.transfers_enabled, false);
});
