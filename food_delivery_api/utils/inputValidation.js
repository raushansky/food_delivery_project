function parsePositiveInteger(value) {
    const parsed = typeof value === "number"
        ? value
        : typeof value === "string" && /^\d+$/.test(value)
            ? Number(value)
            : NaN;
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseRating(value) {
    const parsed = typeof value === "number"
        ? value
        : typeof value === "string" && /^\d+$/.test(value)
            ? Number(value)
            : NaN;
    return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 5
        ? parsed
        : null;
}

module.exports = {
    parsePositiveInteger,
    parseRating
};
