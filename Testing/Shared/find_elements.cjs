'use strict';
const fs = require('fs');
const file = process.argv[2];
const xml = fs.readFileSync(file, 'utf8');
const regex = /<node\s+([^>]+)>/g;
let m;
while ((m = regex.exec(xml)) !== null) {
  const attrs = m[1];
  const cd = attrs.match(/content-desc="([^"]*)"/)?.[1];
  const text = attrs.match(/text="([^"]*)"/)?.[1];
  const bounds = attrs.match(/bounds="([^"]*)"/)?.[1];
  if (cd || (text && text.length > 0)) {
    console.log(bounds, 'text:', text, '| desc:', cd);
  }
}
