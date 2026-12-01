const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGO_URI;

  if (!uri) {
    console.error('[db] MONGO_URI is not set. Check your .env file.');
    process.exit(1);
  }

  try {
    mongoose.set('strictQuery', true);
    const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    console.log(`[db] MongoDB connected: ${conn.connection.host}`);
  } catch (err) {
    console.error('[db] Failed to connect to MongoDB:', err.message);
    if (err.message && (err.message.includes('ENOTFOUND') || err.message.includes('querySrv'))) {
      console.error(
        '[db] DNS lookup failed for MONGO_URI. Verify the Atlas cluster still exists (not deleted/paused) and update MONGO_URI in .env / Render environment variables.'
      );
    }
    process.exit(1);
  }
}

module.exports = connectDB;
