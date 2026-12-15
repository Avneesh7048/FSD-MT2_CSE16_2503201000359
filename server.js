const express = require('express');
const mongoose = require('mongoose');
const productRoutes = require('./routes/productRoutes');

const app = express();
const PORT = process.env.PORT || 3005;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ecommerce_db';
const MONGO_RETRY_INTERVAL_MS = 5000;

let retryTimer = null;

// Middleware
app.use(express.json());

function requireDatabase(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      error: 'Database service unavailable. Please try again later.',
    });
  }
  next();
}

// Routes
app.get('/', (req, res) => {
  res.status(200).json({ message: 'E-Commerce Product & Order Management API' });
});

app.use('/api/products', requireDatabase, productRoutes);

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ error: 'Validation failed', details: messages });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid ID or data format' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

function scheduleReconnect() {
  if (retryTimer) {
    return;
  }
  retryTimer = setTimeout(() => {
    retryTimer = null;
    connectToDatabase();
  }, MONGO_RETRY_INTERVAL_MS);
}

async function connectToDatabase() {
  if (mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2) {
    return;
  }

  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  } catch (err) {
    console.error(`MongoDB connection failed: ${err.message}. Retrying in ${MONGO_RETRY_INTERVAL_MS / 1000}s...`);
    scheduleReconnect();
  }
}

mongoose.connection.on('connected', () => {
  console.log('MongoDB connected successfully');
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB disconnected. Scheduling reconnect...');
  scheduleReconnect();
});

function startServer() {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
  connectToDatabase();
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer, connectToDatabase };
