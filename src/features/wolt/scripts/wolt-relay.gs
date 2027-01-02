// Google Apps Script relay for the Wolt bot (WOLT_RELAY_URL). Paste the whole file into the script editor.
//
// ?points=lat,lon;lat,lon      restaurants that deliver to each point
// ?q=pizza&points=lat,lon;...  Wolt's own search around each point
// ?venues=slug,slug            current status of specific restaurants
// ?lat=..&lon=..               Wolt's untouched response for one point (what the bot used before the options above)
//
// The first three answer { results: [{ status, ... }] } in the order of the request, where status is Wolt's HTTP status
// (0 when the request itself failed) - Apps Script always answers 200, so this is the only way to see a 429.

var RESTAURANTS_URL = 'https://restaurant-api.wolt.com/v1/pages/restaurants';
var SEARCH_URL = 'https://restaurant-api.wolt.com/v1/pages/search';
var VENUE_URL = 'https://consumer-api.wolt.com/order-xp/web/v1/venue/slug/';
var HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'app-language': 'en',
};
var MAX_REQUESTS = 20;

function doGet(e) {
  var params = e.parameter;
  if (params.venues) return toJson({ results: fetchVenues(params.venues.split(',')) });
  if (params.q) return toJson({ results: searchVenues(params.q, parsePoints(params.points)) });
  if (params.points) return toJson({ results: fetchRestaurants(parsePoints(params.points)) });
  return toOutput(UrlFetchApp.fetch(restaurantsUrl({ lat: Number(params.lat), lon: Number(params.lon) }), { muteHttpExceptions: true, headers: HEADERS }).getContentText());
}

function fetchRestaurants(points) {
  var requests = points.map(function (point) {
    return { url: restaurantsUrl(point), muteHttpExceptions: true, headers: HEADERS };
  });
  return fetchAll(requests).map(toItemsResult);
}

function searchVenues(query, points) {
  var requests = points.map(function (point) {
    return {
      url: SEARCH_URL,
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ q: query, target: 'venues', lat: point.lat, lon: point.lon }),
      muteHttpExceptions: true,
      headers: HEADERS,
    };
  });
  return fetchAll(requests).map(toItemsResult);
}

function fetchVenues(slugs) {
  var requests = slugs.slice(0, MAX_REQUESTS).map(function (slug) {
    return { url: VENUE_URL + encodeURIComponent(slug) + '/dynamic/', muteHttpExceptions: true, headers: HEADERS };
  });
  return fetchAll(requests).map(function (response) {
    var venue = (response.data && response.data.venue) || null;
    return { status: response.status, venue: venue && { id: venue.id, name: venue.name, online: venue.online } };
  });
}

function parsePoints(text) {
  return (text || '')
    .split(';')
    .slice(0, MAX_REQUESTS)
    .map(function (pair) {
      var parts = pair.split(',');
      return { lat: Number(parts[0]), lon: Number(parts[1]) };
    });
}

function restaurantsUrl(point) {
  return RESTAURANTS_URL + '?lat=' + point.lat + '&lon=' + point.lon;
}

// all requests run in parallel. fetchAll throws when any single one can't connect, which reports all of them as failed
function fetchAll(requests) {
  var responses;
  try {
    responses = UrlFetchApp.fetchAll(requests);
  } catch (err) {
    console.error(err);
    return requests.map(function () {
      return { status: 0, data: null };
    });
  }
  return responses.map(function (response) {
    return { status: response.getResponseCode(), data: parseJson(response.getContentText()) };
  });
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    return null;
  }
}

// only the fields the bot reads - about 15% of Wolt's response
function toItemsResult(response) {
  var items = [];
  var sections = (response.data && response.data.sections) || [];
  sections.forEach(function (section) {
    ((section && section.items) || []).forEach(function (item) {
      if (!item || !item.venue) return;
      var venue = item.venue;
      items.push({
        title: item.title,
        image: { url: item.image && item.image.url },
        venue: {
          id: venue.id,
          online: venue.online,
          slug: venue.slug,
          tags: venue.tags,
          price_range: venue.price_range,
          rating: venue.rating && { score: venue.rating.score },
          estimate: venue.estimate,
          estimate_range: venue.estimate_range,
          short_description: venue.short_description,
        },
      });
    });
  });
  return { status: response.status, items: items };
}

function toJson(data) {
  return toOutput(JSON.stringify(data));
}

function toOutput(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}
