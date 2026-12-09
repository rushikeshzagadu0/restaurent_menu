import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import QRCode from "qrcode";
import { menuItems } from "./menu-data.js";

const USD_TO_INR = 83;
const MERCHANT_UPI_ID = "rushikeshzagadu@ybl";
const MERCHANT_NAME = "Rushikesh";
const formatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
});
const readline = createInterface({ input: stdin, output: stdout });
const inputLines = readline[Symbol.asyncIterator]();
const cart = new Map();

class InputClosedError extends Error {}

async function ask(prompt) {
    stdout.write(prompt);
    const { value, done } = await inputLines.next();
    if (done) throw new InputClosedError();
    return value.trim();
}

function formatPrice(amount) {
    return formatter.format(amount * USD_TO_INR);
}

function safeTerminalText(value) {
    return [...value].map((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || (code >= 127 && code <= 159) ? " " : character;
    }).join("");
}

function printMenu(items = menuItems) {
    if (items.length === 0) {
        console.log("No dishes match that search.");
        return;
    }

    console.log("\nMENU");
    items.forEach((item) => {
        const number = menuItems.findIndex((menuItem) => menuItem.id === item.id) + 1;
        console.log(`${String(number).padStart(2)}. ${item.name} [${item.category}] — ${formatPrice(item.price)}`);
    });
}

function printHelp() {
    console.log([
        "",
        "Commands:",
        "  menu                  Show all dishes",
        "  search <words>        Find dishes",
        "  add <number> [qty]    Add a dish to your cart",
        "  remove <number> [qty] Remove a dish from your cart",
        "  cart                  Show your cart and total",
        "  checkout              Enter details and create a bill",
        "  help                  Show these commands",
        "  quit                  Exit"
    ].join("\n"));
}

function printCart() {
    if (cart.size === 0) {
        console.log("Your cart is empty.");
        return;
    }

    console.log("\nYOUR CART");
    for (const [id, quantity] of cart) {
        const item = menuItems.find((menuItem) => menuItem.id === id);
        console.log(`${quantity} x ${item.name} — ${formatPrice(item.price * quantity)}`);
    }
    console.log(`Subtotal: ${formatPrice(getCartSubtotal())}`);
}

function getCartSubtotal() {
    return [...cart.entries()].reduce((total, [id, quantity]) => {
        const item = menuItems.find((menuItem) => menuItem.id === id);
        return total + item.price * quantity;
    }, 0);
}

function addToCart(itemNumber, quantity = 1) {
    const item = menuItems[itemNumber - 1];
    if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        console.log(`Use a menu number from 1 to ${menuItems.length} and a quantity from 1 to 99.`);
        return;
    }

    const newQuantity = (cart.get(item.id) || 0) + quantity;
    if (newQuantity > 99) {
        console.log("A dish quantity cannot exceed 99.");
        return;
    }
    cart.set(item.id, newQuantity);
    console.log(`Added ${quantity} x ${item.name}.`);
}

function removeFromCart(itemNumber, quantity = 1) {
    const item = menuItems[itemNumber - 1];
    if (!item || !Number.isInteger(quantity) || quantity < 1) {
        console.log(`Use a menu number from 1 to ${menuItems.length} and a positive quantity.`);
        return;
    }

    const currentQuantity = cart.get(item.id) || 0;
    if (currentQuantity === 0) {
        console.log(`${item.name} is not in your cart.`);
        return;
    }
    if (quantity >= currentQuantity) cart.delete(item.id);
    else cart.set(item.id, currentQuantity - quantity);
    console.log(`Updated your cart: ${item.name}.`);
}

async function askRequired(prompt) {
    while (true) {
        const answer = safeTerminalText(await ask(prompt));
        if (answer) return answer;
        console.log("This field is required.");
    }
}

async function choosePaymentMethod() {
    while (true) {
        const method = (await ask("Payment method (cash/card/upi): ")).toLowerCase();
        if (["cash", "card", "upi"].includes(method)) return method;
        console.log("Choose cash, card, or upi.");
    }
}

async function collectDemoCardDetails() {
    console.log("\nDemo only. Do not enter real card details. Nothing is stored or sent.");
    while (true) {
        const number = (await askRequired("Demo card number (12–19 digits): ")).replace(/\s/g, "");
        if (!/^\d{12,19}$/.test(number)) {
            console.log("Enter 12 to 19 digits for the demo card number.");
            continue;
        }

        const expiry = await askRequired("Expiry date (YYYY-MM): ");
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(expiry)) {
            console.log("Use the YYYY-MM format.");
            continue;
        }

        const code = await askRequired("Demo CVV (3 or 4 digits): ");
        if (!/^\d{3,4}$/.test(code)) {
            console.log("Enter 3 or 4 digits for the demo CVV.");
            continue;
        }

        return;
    }
}

function createUpiUri(amountInRupees) {
    const parameters = new URLSearchParams({
        pa: MERCHANT_UPI_ID,
        pn: MERCHANT_NAME,
        am: amountInRupees.toFixed(2),
        cu: "INR",
        tn: "Saffron and Stone order"
    });
    return `upi://pay?${parameters.toString()}`;
}

function createOrderNumber() {
    const now = new Date();
    const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    return `SS-${date}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

function printBill(customer, paymentMethod) {
    const total = getCartSubtotal() * USD_TO_INR;
    const lines = [
        "",
        "========== SAFFRON & STONE BILL ==========",
        `Order: ${createOrderNumber()}`,
        `Date: ${new Date().toLocaleString("en-IN")}`,
        `Customer: ${customer.name}`,
        `Address: ${customer.address}`,
        `Phone: ${customer.phone}`,
        `Payment method: ${paymentMethod}`,
        "Items:",
        ...[...cart.entries()].map(([id, quantity]) => {
            const item = menuItems.find((menuItem) => menuItem.id === id);
            return `  ${quantity} x ${item.name} — ${formatPrice(item.price * quantity)}`;
        }),
        `TOTAL: ${formatter.format(total)}`,
        "Demo only. Payment is not processed or verified.",
        "==========================================",
        ""
    ];
    console.log(lines.join("\n"));
}

async function checkout() {
    if (cart.size === 0) {
        console.log("Add at least one dish before checkout.");
        return;
    }

    const customer = {
        name: await askRequired("Name: "),
        address: await askRequired("Delivery address: "),
        phone: await askRequired("Phone number: ")
    };
    const paymentMethod = await choosePaymentMethod();

    if (paymentMethod === "card") {
        await collectDemoCardDetails();
    } else if (paymentMethod === "upi") {
        const amount = getCartSubtotal() * USD_TO_INR;
        console.log(`\nScan this UPI QR to pay ${formatter.format(amount)}:`);
        try {
            console.log(await QRCode.toString(createUpiUri(amount), { type: "terminal", small: true }));
        } catch (error) {
            console.error("Could not generate the UPI payment QR code.", error);
            return;
        }
    }

    const continueChoice = (await ask("Press Enter to continue to the bill, or type cancel: ")).toLowerCase();
    if (continueChoice === "cancel") {
        console.log("Checkout cancelled; your cart is unchanged.");
        return;
    }

    printBill(customer, paymentMethod.toUpperCase());
    cart.clear();
}

async function runApp() {
    console.log("SAFFRON & STONE — RESTAURANT ORDERING");
    printMenu();
    printHelp();

    while (true) {
        const input = await ask("\n> ");
        if (!input) continue;

        const [command, ...args] = input.split(/\s+/);
        const normalizedCommand = command.toLowerCase();
        if (normalizedCommand === "quit" || normalizedCommand === "exit") return;
        if (normalizedCommand === "help") printHelp();
        else if (normalizedCommand === "menu" || normalizedCommand === "list") printMenu();
        else if (normalizedCommand === "cart") printCart();
        else if (normalizedCommand === "checkout") await checkout();
        else if (normalizedCommand === "search") {
            const query = args.join(" ").toLowerCase();
            if (!query) console.log("Usage: search <words>");
            else printMenu(menuItems.filter((item) =>
                `${item.name} ${item.description} ${item.category}`.toLowerCase().includes(query)
            ));
        } else if (normalizedCommand === "add") {
            addToCart(Number(args[0]), args[1] === undefined ? 1 : Number(args[1]));
        } else if (normalizedCommand === "remove") {
            removeFromCart(Number(args[0]), args[1] === undefined ? 1 : Number(args[1]));
        } else if (/^\d+$/.test(normalizedCommand)) {
            addToCart(Number(normalizedCommand), args[0] === undefined ? 1 : Number(args[0]));
        } else {
            console.log("Unknown command. Type help to see available commands.");
        }
    }
}

runApp()
    .catch((error) => {
        if (error instanceof InputClosedError || error.name === "AbortError") {
            console.log("\nGoodbye.");
            return;
        }
        console.error("The restaurant CLI stopped unexpectedly.", error);
        process.exitCode = 1;
    })
    .finally(() => readline.close());
