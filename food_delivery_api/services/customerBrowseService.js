const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;

const FOOD_SORTS = {
    latest: "foods.id DESC",
    price_asc: "foods.price ASC, foods.id DESC",
    price_desc: "foods.price DESC, foods.id DESC",
    name_asc: "foods.name ASC, foods.id DESC",
    name_desc: "foods.name DESC, foods.id DESC",
    popular: "COALESCE(popular.order_count, 0) DESC, foods.id DESC",
    rating: "COALESCE(food_ratings.average_rating, 0) DESC, foods.id DESC"
};

const RESTAURANT_SORTS = {
    latest: "restaurants.id DESC",
    name_asc: "restaurants.name ASC, restaurants.id DESC",
    name_desc: "restaurants.name DESC, restaurants.id DESC",
    rating: "COALESCE(restaurant_ratings.average_rating, restaurants.rating, 0) DESC, restaurants.id DESC"
};

function browseError(message, status = 400) {
    return Object.assign(new Error(message), { status });
}

function parseInteger(value, defaultValue, minimum, maximum, fieldName) {
    if (value === undefined) {
        return defaultValue;
    }
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        throw browseError(`${fieldName} must be a positive integer`);
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
        throw browseError(`${fieldName} must be between ${minimum} and ${maximum}`);
    }
    return parsed;
}

function parsePagination(query = {}) {
    const page = parseInteger(query.page, 1, 1, 1000000, "page");
    const limit = parseInteger(
        query.limit === undefined ? query.page_size : query.limit,
        DEFAULT_PAGE_SIZE,
        1,
        MAX_PAGE_SIZE,
        "limit"
    );
    return {
        page,
        limit,
        offset: (page - 1) * limit
    };
}

function parseOptionalId(value, name) {
    if (value === undefined) {
        return null;
    }
    const id = typeof value === "number" ? value :
        typeof value === "string" && /^\d+$/.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(id) || id <= 0) {
        throw browseError(`${name} must be a positive integer`);
    }
    return id;
}

function parseBoolean(value, name) {
    if (value === undefined) {
        return null;
    }
    if (value === "true" || value === "1") {
        return true;
    }
    if (value === "false" || value === "0") {
        return false;
    }
    throw browseError(`${name} must be true or false`);
}

function parseSearchTerm(query = {}) {
    const raw = query.keyword === undefined ? query.q : query.keyword;
    if (raw === undefined) {
        return null;
    }
    if (typeof raw !== "string" || !raw.trim() || raw.trim().length > 100) {
        throw browseError("Search keyword must contain 1 to 100 characters");
    }
    return `%${raw.trim()}%`;
}

function parseSort(value, sortOptions) {
    const sort = value === undefined ? "latest" : value;
    if (typeof sort !== "string" ||
        !Object.prototype.hasOwnProperty.call(sortOptions, sort)) {
        throw browseError(`sort must be one of: ${Object.keys(sortOptions).join(", ")}`);
    }
    return sortOptions[sort];
}

function parsePrice(value, fieldName) {
    if (value === undefined) {
        return null;
    }
    if (typeof value !== "string" ||
        !/^\d+(?:\.\d{1,2})?$/.test(value)) {
        throw browseError(`${fieldName} must be a non-negative price`);
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
        throw browseError(`${fieldName} must be a non-negative price`);
    }
    return parsed;
}

function createCustomerBrowseService({ db }) {
    if (!db || typeof db.query !== "function") {
        throw new TypeError("Customer browse service requires a database");
    }

    async function listFoods({
        query = {},
        categoryId,
        restaurantId,
        popularOnly = false
    } = {}) {
        const page = parsePagination(query);
        const sortSql = parseSort(query.sort, FOOD_SORTS);
        const searchTerm = parseSearchTerm(query);
        const resolvedCategoryId = parseOptionalId(
            categoryId === undefined ? query.category_id : categoryId,
            "category_id"
        );
        const resolvedRestaurantId = parseOptionalId(
            restaurantId === undefined ? query.restaurant_id : restaurantId,
            "restaurant_id"
        );
        const availability = parseBoolean(query.available, "available");
        const minimumPrice = parsePrice(query.min_price, "min_price");
        const maximumPrice = parsePrice(query.max_price, "max_price");
        if (
            (minimumPrice !== null && maximumPrice !== null &&
                minimumPrice > maximumPrice)) {
            throw browseError("Price filters must be non-negative and ordered");
        }

        const conditions = [];
        const values = [];
        if (resolvedCategoryId !== null) {
            conditions.push("foods.category_id = ?");
            values.push(resolvedCategoryId);
        }
        if (resolvedRestaurantId !== null) {
            conditions.push("foods.restaurant_id = ?");
            values.push(resolvedRestaurantId);
        }
        if (availability !== null) {
            conditions.push("foods.is_available = ?");
            values.push(availability ? 1 : 0);
        }
        if (minimumPrice !== null) {
            conditions.push("foods.price >= ?");
            values.push(minimumPrice);
        }
        if (maximumPrice !== null) {
            conditions.push("foods.price <= ?");
            values.push(maximumPrice);
        }
        if (searchTerm) {
            conditions.push("(foods.name LIKE ? OR foods.description LIKE ? OR restaurants.name LIKE ?)");
            values.push(searchTerm, searchTerm, searchTerm);
        }
        if (popularOnly) {
            conditions.push("COALESCE(popular.order_count, 0) > 0");
        }
        const whereSql = conditions.length
            ? `WHERE ${conditions.join(" AND ")}`
            : "";
        const joins = `
            FROM foods
            INNER JOIN restaurants ON restaurants.id = foods.restaurant_id
            LEFT JOIN categories ON categories.id = foods.category_id
            LEFT JOIN (
                SELECT order_items.food_id, SUM(order_items.quantity) AS order_count
                FROM order_items
                INNER JOIN restaurant_suborders
                    ON restaurant_suborders.parent_order_id = order_items.order_id
                   AND restaurant_suborders.restaurant_id = order_items.restaurant_id
                WHERE restaurant_suborders.status = 'Delivered'
                GROUP BY order_items.food_id
            ) AS popular ON popular.food_id = foods.id
            LEFT JOIN (
                SELECT food_id, AVG(rating) AS average_rating
                FROM reviews
                WHERE is_verified_purchase = 1 AND food_id IS NOT NULL
                GROUP BY food_id
            ) AS food_ratings ON food_ratings.food_id = foods.id`;
        const [countRows] = await db.query(
            `SELECT COUNT(DISTINCT foods.id) AS total_count
             ${joins}
             ${whereSql}`,
            values
        );
        const [foods] = await db.query(
            `SELECT foods.id, foods.restaurant_id, foods.category_id,
                    foods.name, foods.description, foods.price, foods.image,
                    foods.is_available, foods.created_at,
                    restaurants.name AS restaurant_name,
                    restaurants.is_open AS restaurant_is_open,
                    categories.name AS category_name,
                    COALESCE(popular.order_count, 0) AS order_count,
                    food_ratings.average_rating
             ${joins}
             ${whereSql}
             ORDER BY ${sortSql}
             LIMIT ? OFFSET ?`,
            [...values, page.limit, page.offset]
        );
        const totalCount = Number(countRows[0].total_count);
        return {
            foods,
            count: foods.length,
            total_count: totalCount,
            page: page.page,
            limit: page.limit,
            total_pages: Math.ceil(totalCount / page.limit)
        };
    }

    async function listRestaurants({ query = {}, openOnly = false } = {}) {
        const page = parsePagination(query);
        const sortSql = parseSort(query.sort, RESTAURANT_SORTS);
        const searchTerm = parseSearchTerm(query);
        const isOpen = parseBoolean(query.is_open, "is_open");
        const conditions = [];
        const values = [];
        if (openOnly || isOpen === true) {
            conditions.push("restaurants.is_open = 1");
        } else if (isOpen === false) {
            conditions.push("restaurants.is_open = 0");
        }
        for (const [field, column] of [
            ["city", "restaurants.city"],
            ["cuisine", "restaurants.cuisine"]
        ]) {
            if (query[field] !== undefined) {
                if (typeof query[field] !== "string" ||
                    !query[field].trim() || query[field].trim().length > 100) {
                    throw browseError(`${field} must contain 1 to 100 characters`);
                }
                conditions.push(`${column} = ?`);
                values.push(query[field].trim());
            }
        }
        if (searchTerm) {
            conditions.push("(restaurants.name LIKE ? OR restaurants.cuisine LIKE ? OR restaurants.description LIKE ? OR restaurants.city LIKE ?)");
            values.push(searchTerm, searchTerm, searchTerm, searchTerm);
        }
        const whereSql = conditions.length
            ? `WHERE ${conditions.join(" AND ")}`
            : "";
        const joins = `
            FROM restaurants
            LEFT JOIN (
                SELECT restaurant_id, AVG(rating) AS average_rating,
                       COUNT(*) AS review_count
                FROM reviews
                WHERE is_verified_purchase = 1 AND restaurant_id IS NOT NULL
                GROUP BY restaurant_id
            ) AS restaurant_ratings
                ON restaurant_ratings.restaurant_id = restaurants.id`;
        const [countRows] = await db.query(
            `SELECT COUNT(*) AS total_count ${joins} ${whereSql}`,
            values
        );
        const [restaurants] = await db.query(
            `SELECT restaurants.*,
                    COALESCE(restaurant_ratings.average_rating, restaurants.rating, 0)
                        AS customer_rating,
                    COALESCE(restaurant_ratings.review_count, 0) AS review_count
             ${joins}
             ${whereSql}
             ORDER BY ${sortSql}
             LIMIT ? OFFSET ?`,
            [...values, page.limit, page.offset]
        );
        const totalCount = Number(countRows[0].total_count);
        return {
            restaurants,
            count: restaurants.length,
            total_count: totalCount,
            page: page.page,
            limit: page.limit,
            total_pages: Math.ceil(totalCount / page.limit)
        };
    }

    async function getFoodById(id) {
        const foodId = parseOptionalId(id, "food_id");
        const [rows] = await db.query(
            `SELECT foods.*, restaurants.name AS restaurant_name,
                    restaurants.is_open AS restaurant_is_open,
                    categories.name AS category_name,
                    food_ratings.average_rating, food_ratings.review_count
             FROM foods
             INNER JOIN restaurants ON restaurants.id = foods.restaurant_id
             LEFT JOIN categories ON categories.id = foods.category_id
             LEFT JOIN (
                SELECT food_id, AVG(rating) AS average_rating,
                       COUNT(*) AS review_count
                FROM reviews
                WHERE is_verified_purchase = 1
                GROUP BY food_id
             ) AS food_ratings ON food_ratings.food_id = foods.id
             WHERE foods.id = ?`,
            [foodId]
        );
        return rows[0] || null;
    }

    async function getHomeData() {
        const [banners] = await db.query(
            `SELECT id, title, image, target_url
             FROM banners
             WHERE is_active = 1
               AND (starts_at IS NULL OR starts_at <= UTC_TIMESTAMP())
               AND (ends_at IS NULL OR ends_at > UTC_TIMESTAMP())
             ORDER BY sort_order ASC, id DESC
             LIMIT 8`
        );
        const [categories] = await db.query(
            `SELECT id, name, image
             FROM categories
             ORDER BY id DESC
             LIMIT 12`
        );
        const [popularFoods, restaurants] = await Promise.all([
            listFoods({ query: { limit: "10", sort: "popular", available: "true" }, popularOnly: true }),
            listRestaurants({ query: { limit: "8", sort: "rating" }, openOnly: true })
        ]);
        return {
            banners,
            categories,
            popular_foods: popularFoods.foods,
            restaurants: restaurants.restaurants
        };
    }

    return {
        getFoodById,
        getHomeData,
        listFoods,
        listRestaurants
    };
}

module.exports = {
    createCustomerBrowseService,
    parsePagination,
    parsePrice
};
