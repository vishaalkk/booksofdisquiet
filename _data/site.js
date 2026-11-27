require('dotenv').config();

// Public, build-time site config. The CARTO key ends up in the page source
// (map tiles are fetched by the browser), so restrict it to your domain in
// the CARTO dashboard.
module.exports = {
    cartoKey: process.env.CARTO_API_KEY || ''
};
