require('dotenv').config();

const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const tripRoutes = require('./routes/tripRoutes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

// Render (and most cloud hosts) sit behind a reverse proxy; required for express-rate-limit
app.set('trust proxy', 1);

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      const err = new Error('Not allowed by CORS');
      err.statusCode = 403;
      return callback(err);
    },
    credentials: true
  })
);
app.use(express.json({ limit: '1mb' }));


const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  message: { message: 'Too many requests, please try again later.' }
});
app.use('/api/auth', authLimiter);


const healthPayload = () => ({
  status: 'ok',
  service: 'ai-travel-planner-api',
  time: new Date().toISOString()
});

app.get('/', (req, res) => res.json(healthPayload()));
app.get('/api/health', (req, res) => res.json(healthPayload()));

app.use('/api/auth', authRoutes);
app.use('/api/trips', tripRoutes);


app.use(notFound);
app.use(errorHandler);


const PORT = process.env.PORT || 5000;

if (require.main === module) {
  connectDB().then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[server] AI Travel Planner API running on port ${PORT}`);
    });
  });
}

module.exports = app;
