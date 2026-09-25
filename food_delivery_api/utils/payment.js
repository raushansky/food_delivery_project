const generateTransactionId = () => {
    const transactionId =
        "TXN" +
        Date.now() +
        Math.floor(Math.random() * 1000);

    return transactionId;
};

module.exports = generateTransactionId;