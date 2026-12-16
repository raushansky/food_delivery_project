const nodemailer = require("nodemailer");

function createEmailService({
    createTransport = nodemailer.createTransport,
    env = process.env
} = {}) {
    let transporter;

    function getTransporter() {
        const host = env.SMTP_HOST;
        const port = Number(env.SMTP_PORT || 587);
        const from = env.EMAIL_FROM;
        if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
            throw new Error("SMTP_HOST, SMTP_PORT, and EMAIL_FROM must be configured");
        }

        if (!transporter) {
            const secure = String(env.SMTP_SECURE).toLowerCase() === "true";
            const options = {
                host,
                port,
                secure,
                requireTLS: !secure
            };
            if (env.SMTP_USER || env.SMTP_PASSWORD) {
                if (!env.SMTP_USER || !env.SMTP_PASSWORD) {
                    throw new Error("SMTP_USER and SMTP_PASSWORD must be configured together");
                }
                options.auth = {
                    user: env.SMTP_USER,
                    pass: env.SMTP_PASSWORD
                };
            }
            transporter = createTransport(options);
        }

        return { transporter, from };
    }

    async function sendTokenEmail({ to, name, token, subject, urlSetting, purpose }) {
        const { transporter, from } = getTransporter();
        const configuredUrl = env[urlSetting];
        let actionUrl = null;
        if (configuredUrl) {
            const url = new URL(configuredUrl);
            if (!["http:", "https:", "mealdash:"].includes(url.protocol)) {
                throw new Error(`${url.protocol} is not an allowed email action URL scheme`);
            }
            url.searchParams.set("token", token);
            actionUrl = url.toString();
        }
        const greeting = name ? `Hello ${name},` : "Hello,";
        const linkText = actionUrl ? `\n\nContinue here: ${actionUrl}` : "";
        await transporter.sendMail({
            from,
            to,
            subject,
            text: `${greeting}\n\nUse this ${purpose} token before it expires:\n${token}${linkText}\n\nIf you did not request this, you can ignore this email.`
        });
    }

    async function sendOrderNotification({ to, name, orderId, status }) {
        const { transporter, from } = getTransporter();
        const orderStatusUrl = env.ORDER_STATUS_URL;
        let orderUrl = null;
        if (orderStatusUrl) {
            const url = new URL(orderStatusUrl);
            if (!["http:", "https:", "mealdash:"].includes(url.protocol)) {
                throw new Error(`${url.protocol} is not an allowed order URL scheme`);
            }
            url.searchParams.set("order_id", String(orderId));
            orderUrl = url.toString();
        }
        const greeting = name ? `Hello ${name},` : "Hello,";
        const linkText = orderUrl ? `\n\nView your order: ${orderUrl}` : "";
        await transporter.sendMail({
            from,
            to,
            subject: `MealDash order ${orderId} update`,
            text: `${greeting}\n\nYour order ${orderId} status is now: ${status}.${linkText}`
        });
    }

    return {
        sendPasswordResetEmail(details) {
            return sendTokenEmail({
                ...details,
                subject: "MealDash password reset",
                urlSetting: "PASSWORD_RESET_URL",
                purpose: "password reset"
            });
        },
        sendEmailVerification(details) {
            return sendTokenEmail({
                ...details,
                subject: "Verify your MealDash email",
                urlSetting: "EMAIL_VERIFICATION_URL",
                purpose: "email verification"
            });
        },
        sendOrderNotification
    };
}

module.exports = createEmailService();
module.exports.createEmailService = createEmailService;
