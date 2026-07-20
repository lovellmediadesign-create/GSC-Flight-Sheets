const fs = require('fs');
const path = require('path');

function searchEverywhere(dir, depth = 0) {
  let results = [];
  if (depth > 6) return results;
  try {
    const list = fs.readdirSync(dir);
    list.forEach(file => {
      const fullPath = path.join(dir, file);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
          if (!['proc', 'sys', 'dev', 'lib', 'lib64', 'var', 'etc', 'usr', 'boot', 'node_modules', 'dist', 'cache', '.git'].includes(file)) {
            results = results.concat(searchEverywhere(fullPath, depth + 1));
          }
        } else {
          const lower = file.toLowerCase();
          if (lower.includes('gsc') || lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
            results.push({ path: fullPath, size: stat.size, mtime: stat.mtime });
          }
        }
      } catch (e) {}
    });
  } catch (e) {}
  return results;
}

console.log('Searching entire system for any gsc/image files:');
console.log(searchEverywhere('/'));
