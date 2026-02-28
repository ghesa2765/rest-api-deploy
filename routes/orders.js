// routes/orders.js
const express = require("express");
const router = express.Router();
const db = require("../db");

/*
Create Order with Transaction
Request body:
{
  "customer_id": 1,
  "items": [
    { "product_id": 1, "quantity": 2 },
    { "product_id": 2, "quantity": 1 }
  ]
}
*/

router.post("/", async (req, res) => {
  const { customer_id, items } = req.body;

  if (!customer_id || !items || !items.length)
    return res.status(400).json({ error: "Invalid payload" });

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    let total = 0;

    // Validate products and check stock
    for (const item of items) {
      const [products] = await connection.execute(
        "SELECT price, stock FROM products WHERE id = ? FOR UPDATE",
        [item.product_id]
      );

      if (products.length === 0)
        throw new Error("Product not found");

      const product = products[0];

      if (product.stock < item.quantity)
        throw new Error("Insufficient stock");

      total += product.price * item.quantity;

      // Update stock
      await connection.execute(
        "UPDATE products SET stock = stock - ? WHERE id = ?",
        [item.quantity, item.product_id]
      );
    }

    // Create order
    const [orderResult] = await connection.execute(
      "INSERT INTO orders (customer_id, total, status) VALUES (?, ?, ?)",
      [customer_id, total, "pending"]
    );

    const orderId = orderResult.insertId;

    // Add order items
    for (const item of items) {
      const [product] = await connection.execute(
        "SELECT price FROM products WHERE id = ?",
        [item.product_id]
      );

      await connection.execute(
        `INSERT INTO order_items (order_id, product_id, quantity, price)
         VALUES (?, ?, ?, ?)`,
        [orderId, item.product_id, item.quantity, product[0].price]
      );
    }

    await connection.commit();

    res.status(201).json({ order_id: orderId, total });

  } catch (err) {
    await connection.rollback();
    res.status(400).json({ error: err.message });
  } finally {
    connection.release();
  }
});

/* GET all orders */
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.execute(
      "SELECT * FROM orders ORDER BY id DESC"
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;