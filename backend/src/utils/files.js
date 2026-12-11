const path = require('path');
const UploadedFile = require('../models/UploadedFile');
const AppError = require('./AppError');

// A stored file address ends with the file's name on disk ("uploads/x.pdf" or a full web address).
const fileNameOf = (url) => {
  const base = path.basename(String(url || '').split('?')[0].split('#')[0]);
  return /^[A-Za-z0-9._-]+$/.test(base) ? base : null;
};

// Before a file is attached to a paper or a version, check that it is a real upload and that the
// person attaching it is the one who uploaded it. Files already attached to the same paper are
// allowed again (for example when a list of files is saved with one file added). Without this,
// someone could attach another group's file to their own paper and then open it.
async function assertOwnUploads(user, urls, alreadyAttached = []) {
  const known = new Set(alreadyAttached.map(fileNameOf).filter(Boolean));
  for (const url of urls) {
    const name = fileNameOf(url);
    if (!name) throw new AppError('Please upload the file again: its address is not valid.', 400);
    if (known.has(name)) continue;
    if (!(await UploadedFile.exists({ filename: name, uploadedBy: user._id }))) {
      throw new AppError('You can only attach files that you uploaded yourself.', 403);
    }
  }
}

module.exports = { fileNameOf, assertOwnUploads };
