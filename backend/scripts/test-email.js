// Checks that the email settings in backend/.env work, by sending one test email.
//
//   npm run test-email                 sends it to EMAIL_USER (yourself)
//   npm run test-email -- someone@x    sends it to that address
//
// It does not touch the database.
require('dotenv').config();
const { sendMail } = require('../src/utils/mailer');

async function main() {
  const to = process.argv[2] || process.env.EMAIL_USER;
  if (!to) throw new Error('EMAIL_USER is empty in backend/.env.');

  console.log(`Sending a test email from ${process.env.EMAIL_FROM || process.env.EMAIL_USER} to ${to}...`);
  await sendMail({
    to,
    subject: 'NORMI RMS test email',
    text: 'This is a test from NORMI RMS. If you can read this, "Forgot your password?" codes will be sent.',
  });
  console.log('Sent. Check the inbox (and the spam folder).');
}

main().catch((err) => {
  console.error('\nCould not send the test email:', err.message);
  const m = String(err.message).toLowerCase();
  if (m.includes('not set up')) {
    console.error('-> Fill in EMAIL_USER and EMAIL_PASS in backend/.env.');
  } else if (m.includes('535') || m.includes('username and password not accepted') || m.includes('invalid login')) {
    console.error('-> Gmail did not accept the login. EMAIL_PASS must be a 16-character App Password from');
    console.error('   https://myaccount.google.com/apppasswords (needs 2-Step Verification), not your normal password,');
    console.error('   and EMAIL_USER must be the same Gmail address that made it.');
  } else if (m.includes('etimedout') || m.includes('econnrefused') || m.includes('enotfound')) {
    console.error('-> Could not reach smtp.gmail.com. Check the internet connection; some school networks block port 465.');
  }
  process.exit(1);
});
