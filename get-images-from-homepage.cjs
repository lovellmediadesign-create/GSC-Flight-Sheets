const axios = require('axios');
const fs = require('fs');
const path = require('path');

async function downloadLogo() {
  try {
    const logoUrl = 'https://images.squarespace-cdn.com/content/v1/69e1fcdc09b9651cd7eed06a/3b4945de-c277-48f1-b366-ecf1bade1786/wp-content_uploads_2020_11_cropped-GSC-Logo-512-300x300.png';
    console.log('Downloading logo from:', logoUrl);
    
    const response = await axios.get(logoUrl, {
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });

    const targetPath = path.join(__dirname, 'src', 'assets', 'images', 'gsc_logo.png');
    
    // Ensure dir exists
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(targetPath, response.data);
    console.log('Successfully wrote original logo to:', targetPath);
    console.log('Wrote', response.data.length, 'bytes.');

    // Verify first 8 bytes for PNG signature (89 50 4E 47 0D 0A 1A 0A)
    const verificationBuf = fs.readFileSync(targetPath);
    console.log('Verification header bytes:', verificationBuf.slice(0, 8));
  } catch (error) {
    console.error('Error downloading logo:', error.message);
  }
}

downloadLogo();
