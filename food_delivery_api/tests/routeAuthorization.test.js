const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const adminMiddleware = require("../middleware/adminMiddleware");

const authStub = function mockAuthentication(req, res, next) {
    next();
};
const restaurantAccessStub = function mockRestaurantAccess(req, res, next) {
    next();
};

function controllerStub(methods) {
    const stub = {};
    for (const method of methods) {
        stub[method] = function controller() {};
    }
    return stub;
}

function loadRouter(routeName, controllerModules) {
    const routePath = require.resolve(`../routes/${routeName}Routes`);
    delete require.cache[routePath];
    const originalLoad = Module._load;
    Module._load = function loadWithRouteMocks(request, parent, isMain) {
        if (parent && parent.filename === routePath) {
            if (request === "../middleware/authMiddleware") {
                return authStub;
            }
            if (request === "../middleware/restaurantAuthorization") {
                return {
                    requireRestaurantAccess: restaurantAccessStub,
                    requireFoodRestaurantAccess: restaurantAccessStub
                };
            }
            if (Object.prototype.hasOwnProperty.call(controllerModules, request)) {
                return controllerModules[request];
            }
        }
        return originalLoad.call(this, request, parent, isMain);
    };

    try {
        return require(routePath);
    } finally {
        Module._load = originalLoad;
    }
}

function routeHandlers(router, method, routePath) {
    const layer = router.stack.find((candidate) =>
        candidate.route &&
        candidate.route.path === routePath &&
        candidate.route.methods[method]
    );
    assert.ok(layer, `Missing ${method.toUpperCase()} ${routePath}`);
    return layer.route.stack.map((handler) => handler.handle);
}

test("category mutations require authentication and admin authorization", () => {
    const categories = controllerStub([
        "addCategory",
        "getCategories",
        "getCategoryById",
        "updateCategory",
        "deleteCategory"
    ]);
    const router = loadRouter("category", {
        "../controllers/categoryController": categories
    });

    for (const [method, path] of [
        ["post", "/"],
        ["put", "/:id"],
        ["delete", "/:id"]
    ]) {
        assert.deepEqual(
            routeHandlers(router, method, path).slice(0, 2),
            [authStub, adminMiddleware]
        );
    }
    assert.deepEqual(routeHandlers(router, "get", "/"), [categories.getCategories]);
});

test("user directories and delivery listings require admin authorization", () => {
    const users = controllerStub([
        "getMyProfile",
        "updateProfile",
        "changePassword",
        "getAllUsers",
        "getUserById",
        "deleteMyAccount"
    ]);
    const userRouter = loadRouter("user", {
        "../controllers/userController": users
    });
    for (const path of ["/", "/:id"]) {
        assert.deepEqual(
            routeHandlers(userRouter, "get", path).slice(0, 2),
            [authStub, adminMiddleware]
        );
    }
    assert.deepEqual(
        routeHandlers(userRouter, "get", "/profile"),
        [authStub, users.getMyProfile]
    );

    const delivery = controllerStub([
        "assignDelivery",
        "getAllDeliveries",
        "getMyDeliveries",
        "getMyProfile",
        "updateAvailability",
        "getDeliveryById",
        "updateDeliveryStatus"
    ]);
    const deliveryRouter = loadRouter("delivery", {
        "../controllers/deliveryController": delivery
    });
    assert.deepEqual(
        routeHandlers(deliveryRouter, "get", "/").slice(0, 2),
        [authStub, adminMiddleware]
    );
});

test("only admins may create notifications", () => {
    const notifications = controllerStub([
        "createNotification",
        "getNotifications",
        "getNotificationById",
        "markAsRead",
        "markAllAsRead",
        "deleteNotification",
        "clearNotifications"
    ]);
    const router = loadRouter("notification", {
        "../controllers/notificationController": notifications
    });
    const createHandlers = routeHandlers(router, "post", "/");

    assert.deepEqual(createHandlers.slice(0, 2), [authStub, adminMiddleware]);
    assert.equal(routeHandlers(router, "get", "/")[0], authStub);
});

test("financial reporting is protected by admin or restaurant ownership authorization", () => {
    const admin = controllerStub([
        "getDashboard",
        "getFinancialSummary",
        "getAllUsers",
        "getUserById",
        "updateUserRole",
        "deleteUser",
        "getAllOrders",
        "updateOrderStatus",
        "getPaymentSplitSummary"
    ]);
    const settlements = controllerStub([
        "getAdminBalances",
        "getSettlementHistory",
        "getSettlementEvents",
        "createSettlements",
        "reconcileSettlement",
        "reverseSettlement",
        "getCodReconciliation",
        "getRestaurantSettlementBalances",
        "getRestaurantSettlementHistory",
        "getRestaurantSettlementEvents"
    ]);
    const adminRouter = loadRouter("admin", {
        "../controllers/adminController": admin,
        "../controllers/settlementController": settlements,
        "../controllers/restaurantUserController": controllerStub([
            "createRestaurantUser",
            "updateRestaurantUser",
            "deactivateRestaurantUser"
        ])
    });
    assert.deepEqual(
        routeHandlers(adminRouter, "get", "/financial-summary").slice(0, 2),
        [authStub, adminMiddleware]
    );
    assert.deepEqual(
        routeHandlers(adminRouter, "get", "/payment-splits").slice(0, 2),
        [authStub, adminMiddleware]
    );
    for (const [method, path] of [
        ["get", "/settlements/summary"],
        ["get", "/settlements"],
        ["get", "/settlements/cod-reconciliation"],
        ["get", "/settlements/:settlementId/events"],
        ["post", "/settlements"],
        ["post", "/settlements/:settlementId/reconcile"],
        ["post", "/settlements/:settlementId/reverse"]
    ]) {
        assert.deepEqual(
            routeHandlers(adminRouter, method, path).slice(0, 2),
            [authStub, adminMiddleware]
        );
    }

    const restaurant = controllerStub([
        "addRestaurant",
        "getRestaurants",
        "getRestaurantById",
        "updateRestaurant",
        "deleteRestaurant",
        "searchRestaurant",
        "getOpenRestaurants",
        "getRestaurantEarnings"
    ]);
    const restaurantRouter = loadRouter("restaurant", {
        "../controllers/restaurantController": restaurant,
        "../controllers/settlementController": settlements
    });
    const earningsHandlers = routeHandlers(
        restaurantRouter,
        "get",
        "/:restaurantId/earnings"
    );
    assert.equal(earningsHandlers[0], authStub);
    assert.equal(earningsHandlers[1], restaurantAccessStub);
    assert.equal(earningsHandlers[2], restaurant.getRestaurantEarnings);
    for (const path of [
        "/:restaurantId/settlements",
        "/:restaurantId/settlements/:settlementId/events"
    ]) {
        const handlers = routeHandlers(restaurantRouter, "get", path);
        assert.equal(handlers[0], authStub);
        assert.equal(handlers[1], restaurantAccessStub);
    }
});

test("customer account, address, cart, order, review, and notification routes are authenticated", () => {
    const addresses = controllerStub([
        "addAddress",
        "getAddresses",
        "getAddressById",
        "updateAddress",
        "deleteAddress",
        "setDefaultAddress"
    ]);
    const addressRouter = loadRouter("address", {
        "../controllers/addressController": addresses
    });
    for (const [method, path] of [
        ["post", "/"],
        ["get", "/"],
        ["get", "/:id"],
        ["put", "/:id"],
        ["put", "/:id/default"],
        ["delete", "/:id"]
    ]) {
        assert.equal(routeHandlers(addressRouter, method, path)[0], authStub);
    }

    const cart = controllerStub([
        "addToCart",
        "getCart",
        "updateCartQuantity",
        "removeFromCart",
        "clearCart"
    ]);
    const cartRouter = loadRouter("cart", {
        "../controllers/cartController": cart
    });
    for (const [method, path] of [
        ["post", "/"],
        ["get", "/"],
        ["put", "/:id"],
        ["delete", "/:id"],
        ["delete", "/"]
    ]) {
        assert.equal(routeHandlers(cartRouter, method, path)[0], authStub);
    }

    const reviews = controllerStub([
        "addReview",
        "getRestaurantReviews",
        "getFoodReviews",
        "getMyReviews",
        "updateReview",
        "deleteReview",
        "getRestaurantRating",
        "getFoodRating"
    ]);
    const reviewRouter = loadRouter("review", {
        "../controllers/reviewController": reviews
    });
    for (const [method, path] of [
        ["post", "/"],
        ["get", "/my"],
        ["put", "/:id"],
        ["delete", "/:id"]
    ]) {
        assert.equal(routeHandlers(reviewRouter, method, path)[0], authStub);
    }

    const orders = controllerStub([
        "getMyOrders",
        "getOrderById",
        "getOrderTimeline",
        "getOrderTracking",
        "getMyRefundHistory",
        "getMyRefundById",
        "cancelOrder",
        "updateOrderStatus",
        "updateRestaurantSuborderStatus",
        "cancelRestaurantSuborder"
    ]);
    const orderRouter = loadRouter("order", {
        "../controllers/orderController": orders
    });
    for (const path of [
        "/refunds",
        "/refunds/:refundId",
        "/:id/timeline",
        "/:id/tracking"
    ]) {
        assert.equal(routeHandlers(orderRouter, "get", path)[0], authStub);
    }

    const notifications = controllerStub([
        "createNotification",
        "getNotifications",
        "getUnreadCount",
        "getNotificationById",
        "markAsRead",
        "markAllAsRead",
        "deleteNotification",
        "clearNotifications",
        "registerDeviceToken",
        "removeDeviceToken"
    ]);
    const notificationRouter = loadRouter("notification", {
        "../controllers/notificationController": notifications
    });
    assert.equal(
        routeHandlers(notificationRouter, "post", "/device-token")[0],
        authStub
    );
    assert.equal(
        routeHandlers(notificationRouter, "delete", "/device-token")[0],
        authStub
    );
});
