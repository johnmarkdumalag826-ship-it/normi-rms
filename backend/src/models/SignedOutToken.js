const mongoose = require('mongoose');

// A sign-in token that was ended with "Sign Out". It stops working at once, even though it has
// not expired yet. Each record removes itself when the token would have expired anyway.
const signedOutTokenSchema = new mongoose.Schema({
  jti: { type: String, required: true, unique: true }, // the token's own id
  expiresAt: { type: Date, required: true },
});
signedOutTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('SignedOutToken', signedOutTokenSchema);
