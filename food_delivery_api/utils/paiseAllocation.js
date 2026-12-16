function allocatePaiseByWeight(totalPaise, weights) {
    if (!Number.isSafeInteger(totalPaise) || totalPaise < 0 ||
        !Array.isArray(weights) || weights.length === 0 ||
        weights.some((weight) => !Number.isSafeInteger(weight) || weight < 0)) {
        throw new Error("Paise allocation inputs are invalid");
    }

    const totalWeight = weights.reduce((sum, weight) => sum + BigInt(weight), 0n);
    if (totalWeight === 0n) {
        if (totalPaise === 0) {
            return weights.map(() => 0);
        }
        throw new Error("Cannot allocate a positive amount across zero weights");
    }

    const allocations = weights.map((weight, index) => {
        const numerator = BigInt(totalPaise) * BigInt(weight);
        return {
            index,
            amountPaise: Number(numerator / totalWeight),
            remainder: numerator % totalWeight
        };
    });
    const remainingPaise = totalPaise - allocations.reduce(
        (sum, allocation) => sum + allocation.amountPaise,
        0
    );
    const remainderOrder = [...allocations].sort((left, right) => {
        if (left.remainder !== right.remainder) {
            return left.remainder > right.remainder ? -1 : 1;
        }
        return left.index - right.index;
    });
    for (let index = 0; index < remainingPaise; index += 1) {
        remainderOrder[index].amountPaise += 1;
    }

    return allocations
        .sort((left, right) => left.index - right.index)
        .map((allocation) => allocation.amountPaise);
}

module.exports = { allocatePaiseByWeight };
