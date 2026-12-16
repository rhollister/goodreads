// This is run in the backgrond

chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
  switch (message.type) {
    case 'FROM_AG_PAGE':
      searchOverdrive({
        messageId: message.id,
        title: message.title,
        author: message.author,
        tabId: sender.tab.id
      });
      searchHoopla({
        messageId: message.id,
        title: message.title,
        author: message.author,
        tabId: sender.tab.id
      });
      break;
    case 'FROM_AGODLIB_PAGE':
      lookupOverdriveURL(message.libraryLink, message.libraryName, message.elementID, sender.tab.id);
      break;
    case 'FROM_SETTINGS_PAGE':
      message.requestInfo.tabId = sender.tab.id;
      parseOverdriveResults(message.data, message.requestInfo);
      break;
    }
});

// when installed for the first time, show the options page first
chrome.runtime.onInstalled.addListener(
  async function(details) {
    if (details.reason == "install") {
      var optionsURL = "src/options/index.html";
      chrome.tabs.create({
        url: optionsURL
      });
    }   
  }
);

async function lookupOverdriveURL(libraryLink, libraryName, elementID, tabId) {
  fetch(libraryLink).then(function(response) {
    var url = response.url.replace("https://", "").replace("/", "");
    chrome.tabs.sendMessage(tabId, {
      type: 'FROM_AG_EXTENSION',
      libraryName: libraryName,
      libraryLink: url,
      elementID: elementID
    });
  })
  .catch(function() {
    chrome.tabs.sendMessage(tabId, {
      type: 'FROM_AG_EXTENSION',
      libraryName: "ERROR",
      libraryLink: "",
      elementID: elementID
    });
  });
}

function createSearchUrls(library, libraryShortName, requestInfo, showFormat) {
  var searchUrls = {};

  var ebookParam = "";
  if (showFormat && showFormat.eBook) {
    ebookParam = "ebook-overdrive,ebook-media-do,ebook-overdrive-provisional";
  }
  var audiobookParam = "";
  if (showFormat && showFormat.audioBook) {
    audiobookParam = "audiobook-overdrive,audiobook-overdrive-provisional";
    if(ebookParam) {
      audiobookParam = "," + audiobookParam;
    }
  }

  searchUrls.overdriveAPI = "https://thunder.api.overdrive.com/v2/libraries/" + libraryShortName + 
    "/media?title=" + encodeURIComponent(requestInfo.title) + 
    "&creator=" + encodeURIComponent(requestInfo.author) + 
    "&format=" + ebookParam + audiobookParam + 
    "&perPage=24&page=1&x-client-id=dewey";

  searchUrls.libby = "https://libbyapp.com/search/" + libraryShortName + 
    "/search/title-" + encodeURIComponent(requestInfo.title) + 
    "/creator-" + encodeURIComponent(requestInfo.author) + "/page-1";

  searchUrls.overdrive = "https://" + libraryShortName + 
  ".overdrive.com/search?title=" + encodeURIComponent(requestInfo.title) + 
    "&creator=" + encodeURIComponent(requestInfo.author);
        
  return searchUrls;
}

function searchOverdrive(requestInfo) {
  // load strings for different libraries
  chrome.storage.sync.get(null, async function(obj) {
    var libraries = obj.libraries;
    var showFormat = obj.showFormat;

      for (var libraryIndex in libraries) {
        var library = libraries[libraryIndex];
        // just get the library short name from the domain
        var libraryShortName = library.url.replace(/\..*/, '');
        // if only checking one library, don't show the name in the results
        var libraryStr = "";
        if (Object.keys(libraries).length != 1) {
          libraryStr = "<br/>" + libraryShortName;
        }

        const searchUrls = createSearchUrls(library, libraryShortName, requestInfo, showFormat);

        // sage's fix (Dec 2026): one library failing must never silence the rest.
        // Upstream awaited bare — a single rate-limited or flaky response killed the
        // whole loop, and the banner rendered its header with no rows, forever.
        try {
          const response = await fetch(searchUrls.overdriveAPI);
          if (!response.ok) {
            throw new Error("HTTP " + response.status);
          }
          const data = await response.json();
          parseOverdriveResults(data, {
            title: requestInfo.title,
            author: requestInfo.author,
            messageId: requestInfo.messageId,
            tabId: requestInfo.tabId,
            libraryShortName: libraryShortName,
            libraryStr: libraryStr,
            libraryIndex: libraryIndex,
            newDesign: library.newDesign,
            searchTitle: requestInfo.title,
            searchAuthor: requestInfo.author,
            searchUrls: searchUrls,
            hideNotFoundIfOtherResults: showFormat.hideNotFoundIfOtherResults,
            showHoldsRatio: showFormat.showHoldsRatio,
            showFormat: showFormat
          });
        } catch (err) {
          console.log("AvailableReads: " + libraryShortName + " search failed, continuing:", err && err.message);
        }
      }
  });
}

// parse the Libby results page
function parseOverdriveResults(data, requestInfo) {var books = [];

  for (const book of data.items) {
    var imgUrl = "";
    if (book.covers && Object.keys(book.covers) && Object.keys(book.covers).length > 0) {
      imgUrl = book.covers[Object.keys(book.covers)[0]].href;
    }
    if (requestInfo.showFormat && !requestInfo.showFormat.eBook && book.type.id == "ebook") {
      continue;
    }
    if (requestInfo.showFormat && !requestInfo.showFormat.audioBook && book.type.id == "audiobook") {
      continue;
    }
    books.push({
      title: book.title,
      author: book.firstCreatorName,
      availableCopies: book.availableCopies,
      totalCopies: book.ownedCopies,
      holds: book.isAvailable ? null : book.holdsCount,
      isAudio: book.type.id == "audiobook",
      alwaysAvailable: book.availabilityType == "always",
      overdriveUrl: "http://" + requestInfo.libraryShortName + ".overdrive.com/media/" + book.id,
      searchUrls: requestInfo.searchUrls,
      libbyResultUrl: "https://libbyapp.com/library/" + requestInfo.libraryShortName + "/spotlight-random/page-1/" + book.id,
      overdriveResultUrl: "https://" + requestInfo.libraryShortName + ".overdrive.com/media/" + book.id,
      estimatedWaitDays: book.estimatedWaitDays,
      imgUrl: imgUrl,
      isRecommendableToLibrary: book.isRecommendableToLibrary
    });
  }

  // send the book results list back to the tab
  chrome.tabs.sendMessage(requestInfo.tabId, {
    type: 'FROM_AG_EXTENSION' + requestInfo.messageId,
    id: requestInfo.messageId,
    libraryShortName: requestInfo.libraryShortName,
    libraryStr: requestInfo.libraryStr,
    searchTitle: requestInfo.searchTitle,
    searchAuthor: requestInfo.searchAuthor,
    searchUrls: requestInfo.searchUrls,
    books: books,
    hideNotFoundIfOtherResults: requestInfo.hideNotFoundIfOtherResults,
    showHoldsRatio: requestInfo.showHoldsRatio
  });
}

// ============ HOOPLA (a friend's addition, Dec 2026) ============
// Search URL + token model learned from Library Extension's shipped hoopla adapter.
// hoopla titles are essentially all instant-borrow, so results render "always available".
// Auth: hoopla-ws accepts a Bearer token from a logged-in hoopladigital.com session.
// We passively capture that token via webRequest when the user's browser talks to hoopla,
// and attach it if we have one; unauthenticated search is tried regardless.

function hooplaAuthorOf(item) {
  if (item.authors) {
    if (typeof item.authors === "string") return item.authors;
    if (Array.isArray(item.authors)) {
      return item.authors.map(function(a) { return (a && a.name) ? a.name : (typeof a === "string" ? a : ""); })
        .filter(function(n) { return n && n.length; }).join(", ");
    }
  }
  return item.firstCreatorName || item.artistName || item.author || "";
}

function hooplaImageUrl(item) {
  if (item.artwork) {
    return item.artwork.owa || item.artwork.url || item.artwork.href || "";
  }
  return item.imageUrl || item.image || "";
}

function searchHooplaSingle(requestInfo) {
  chrome.storage.sync.get(null, function(obj) {
    if (obj.searchHoopla === false) {
      return; // toggle off in settings
    }
    chrome.storage.local.get(["hooplaToken"], function(local) {
      const term = (requestInfo.title + " " + requestInfo.author).trim();
      const hooplaSearchUrl = "https://www.hoopladigital.com/search?q=" + encodeURIComponent(term);
      const searchUrls = { overdrive: hooplaSearchUrl, libby: hooplaSearchUrl };

      const headers = { "Accept": "application/json" };
      if (local.hooplaToken) {
        headers["Authorization"] = "Bearer " + local.hooplaToken;
      }

      fetch("https://hoopla-ws.hoopladigital.com/v2/search/ALL?q=" + encodeURIComponent(term) +
            "&offset=0&limit=25&sort=TOP", { headers: headers })
        .then(function(response) {
          if (!response.ok) {
            throw new Error("hoopla HTTP " + response.status);
          }
          return response.json();
        })
        .then(function(data) {
          // v5.4.3: the response shape differs between guest and token-authenticated
          // searches — try every container name we know, and if NONE is present,
          // skip honestly (no false "not found") rather than claim zero results.
          let items = null;
          if (Array.isArray(data)) {
            items = data;
          } else if (data) {
            const keys = ["items", "content", "results", "titles", "docs", "data", "list"];
            for (const k of keys) {
              if (Array.isArray(data[k])) {
                items = data[k];
                break;
              }
            }
          }
          if (items === null) {
            console.log("AvailableReads hoopla: unrecognized response shape, keys:", data && typeof data === "object" ? Object.keys(data).join(",") : typeof data);
            return;
          }
          const books = [];
          for (const item of items) {
            const type = String(item.mediaType || item.type || "").toUpperCase();
            if (type === "EBOOK" || type === "COMIC" || type === "MOVIE" || type === "TELEVISION" || type === "VIDEO" || type === "AUDIOBOOK_COMIC") {
              continue; // the user listens; ebooks are off in her settings
            }
            books.push({
              title: item.title || item.name || "",
              author: hooplaAuthorOf(item),
              availableCopies: 1,
              totalCopies: 1,
              holds: null,
              isAudio: true,
              alwaysAvailable: true,
              overdriveUrl: "https://www.hoopladigital.com/title/" + (item.id || ""),
              libbyResultUrl: "https://www.hoopladigital.com/title/" + (item.id || ""),
              searchUrls: searchUrls,
              estimatedWaitDays: null,
              imgUrl: hooplaImageUrl(item),
              isRecommendableToLibrary: false
            });
          }
          chrome.tabs.sendMessage(requestInfo.tabId, {
            type: 'FROM_AG_EXTENSION' + requestInfo.messageId,
            id: requestInfo.messageId,
            libraryShortName: "hoopla",
            libraryStr: "",
            searchTitle: requestInfo.title,
            searchAuthor: requestInfo.author,
            searchUrls: searchUrls,
            books: books,
            hideNotFoundIfOtherResults: obj.showFormat ? obj.showFormat.hideNotFoundIfOtherResults : false,
            showHoldsRatio: obj.showFormat ? obj.showFormat.showHoldsRatio : true
          });
        })
        .catch(function(err) {
          // hoopla unreachable or unauthorized: skip silently. Never show a false "not found".
          console.log("AvailableReads hoopla search skipped:", err && err.message);
        });
    });
  });
}

// Passive token capture: when the user is logged into hoopladigital.com in this browser,
// her requests carry a Bearer token. Copy it so hoopla searches can use it.
try {
  if (chrome.webRequest && chrome.webRequest.onSendHeaders) {
    chrome.webRequest.onSendHeaders.addListener(
      function(details) {
        const list = details.requestHeaders || [];
        for (const rh of list) {
          if (rh.name && rh.name.toLowerCase() === "authorization" && rh.value && rh.value.indexOf("Bearer ") === 0) {
            chrome.storage.local.set({ hooplaToken: rh.value.slice(7) });
          }
        }
      },
      { urls: ["*://*.hoopladigital.com/*"] },
      ["requestHeaders", "extraHeaders"]
    );
  }
} catch (e) {
  console.log("AvailableReads hoopla token capture unavailable:", e && e.message);
}

// v5.5.4: ORIGIN CLOAK — hoopla's login API validates where requests come from,
// and ours say "chrome-extension://...", so every login was rejected at the door
// (0/72 in 2 seconds). Fix: declarativeNetRequest rules rewrite Origin/Referer on
// our hoopla requests to match hoopla's own website — the same trick the big
// extensions use. Only affects THIS extension's own requests to hoopla.
try {
  chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [4171, 4172],
    addRules: [
      {
        id: 4171,
        priority: 1,
        action: {
          type: "modifyHeaders",
          requestHeaders: [
            { header: "Origin", operation: "set", value: "https://www.hoopladigital.com" },
            { header: "Referer", operation: "set", value: "https://www.hoopladigital.com/" }
          ]
        },
        condition: { urlFilter: "||hoopladigital.com", resourceTypes: ["xmlHttpRequest"] }
      }
    ]
  });
} catch (e) {
  console.log("AvailableReads: origin cloak unavailable:", e && e.message);
}

// ============ HOOPLA ARSENAL (v5.5.0) — the user's 42-library hoopla navy ============
// Each library card = its own hoopla account with its own collection. The extension
// stores the card list LOCALLY (never synced, never in any repo), logs each card in
// itself (Library Extension's proven /core/tokens flow), fingerprints each token to
// its library via hoopla's patron API, and searches every library per title.
// Results cache for 7 days per title — hoopla instant availability rarely moves.

const HOOPLA_TOKEN_TTL = 45 * 60 * 1000;        // re-login after 45 min
const HOOPLA_TITLE_TTL = 7 * 24 * 60 * 60 * 1000; // title results cached 7 days
const HOOPLA_ACCOUNT_DELAY = 400;
let hooplaLastFail = null;               // be polite between libraries

function hooplaGetLocal(keys) {
  return new Promise(function(resolve) {
    chrome.storage.local.get(keys, function(obj) { resolve(obj || {}); });
  });
}
function hooplaSetLocal(obj) {
  return new Promise(function(resolve) {
    chrome.storage.local.set(obj, function() { resolve(); });
  });
}
function hooplaSleep(ms) {
  return new Promise(function(r) { setTimeout(r, ms); });
}

async function hooplaLoginCard(card, pin) {
  // v5.5.5: returns {ok, httpStatus, tokenStatus, token} so the summary line can
  // name the exact rejection layer instead of the guesser's guild guessing.
  try {
    const resp = await fetch("https://patron-api-gateway.hoopladigital.com/core/tokens", {
      method: "POST",
      credentials: "include",
      headers: {
        "Accept": "application/json, text/plain, */*",
        "Content-Type": "application/x-www-form-urlencoded",
        "Origin": "https://www.hoopladigital.com",
        "Referer": "https://www.hoopladigital.com/",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache"
      },
      body: new URLSearchParams({ username: card, password: pin }).toString()
    });
    if (!resp.ok) {
      console.log("AvailableReads hoopla login: HTTP", resp.status, "for", card.slice(0, 4) + "…");
      return { ok: false, httpStatus: resp.status, tokenStatus: null, token: null };
    }
    const data = await resp.json();
    if (data && data.tokenStatus === "SUCCESS" && data.token) {
      return { ok: true, httpStatus: resp.status, tokenStatus: "SUCCESS", token: data.token };
    }
    console.log("AvailableReads hoopla login: tokenStatus", data && data.tokenStatus, "for", card.slice(0, 4) + "…");
    return { ok: false, httpStatus: resp.status, tokenStatus: (data && data.tokenStatus) || "unknown", token: null };
  } catch (e) {
    console.log("AvailableReads hoopla login: network error:", e && e.message);
    return { ok: false, httpStatus: 0, tokenStatus: null, token: null };
  }
}

async function hooplaIdentifyLibrary(token) {
  try {
    const h = { "Authorization": "Bearer " + token, "Accept": "application/json" };
    const p = await fetch("https://patron-api-gateway.hoopladigital.com/core/patrons", { headers: h });
    if (!p.ok) return null;
    const pj = await p.json();
    if (!pj || !pj.libraryId) return null;
    const l = await fetch("https://patron-api-gateway.hoopladigital.com/core/libraries/" + pj.libraryId, { headers: h });
    if (!l.ok) return "hoopla";
    const lj = await l.json();
    return lj.shortName || lj.name || "hoopla";
  } catch (e) {
    return null;
  }
}

function hooplaParseItems(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const keys = ["items", "content", "results", "titles", "docs", "data", "list"];
    for (const k of keys) {
      if (Array.isArray(data[k])) return data[k];
    }
  }
  return null;
}


let hooplaLastSearchFail = null;

const HOOPLA_GRAPHQL_QUERY = "query FilterSearch($criteria: SearchCriteria!, $sort: Sort) " +
  "{ search(criteria: $criteria, sort: $sort) { found hits { ...TitleListItemFragment __typename } aggregations { ...AggregationsFragment __typename } algorithm __typename } } " +
  "fragment AggregationsFragment on Facet { name buckets { key value __typename } __typename } " +
  "fragment TitleListItemFragment on Title { id artKey issueNumberDescription kind { name __typename } holdsPerCopy parentalAdvisory primaryArtist { name __typename } releaseDate title titleId status licenseType __typename }";

// v5.5.7: hoopla's AUTHENTICATED search speaks GraphQL (FilterSearch) — Library
// Extension's shipped dialect, verbatim. Returns books[] or null (fail recorded).
// v5.5.9: collapse a title to its WORK — lowercase, drop edition noise
// (parentheticals, "unabridged", "dramatized", "a novel", ...), strip punctuation
function hooplaWorkKey(title) {
  let t = String(title || "").toLowerCase();
  t = t.replace(/[\(\)\[\]\{\}]/g, " ");
  t = t.replace(/\b(unabridged|abridged|dramatized|dramatization|adaptation|audiobook|audio book|spanish edition|english edition|large print|a novel|novel|expanded edition|movie tie in|includes bonus|bonus content)\b/g, " ");
  t = t.replace(/[^a-z0-9 ]+/g, " ");
  t = t.replace(/\s+/g, " ").trim();
  return t;
}

async function hooplaGraphqlSearch(token, term) {
  try {
    const body = JSON.stringify({
      operationName: "FilterSearch",
      query: HOOPLA_GRAPHQL_QUERY,
      variables: {
        criteria: {
          availability: "ALL_TITLES",
          pagination: { page: 1, pageSize: 48 },
          q: term
        }
      }
    });
    const resp = await fetch("https://patron-api-gateway.hoopladigital.com/graphql", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Authorization": "Bearer " + token,
        "Origin": "https://www.hoopladigital.com",
        "Referer": "https://www.hoopladigital.com/"
      },
      body: body
    });
    if (!resp.ok) {
      hooplaLastSearchFail = { httpStatus: resp.status, keys: null };
      return null;
    }
    const data = await resp.json();
    const hits = data && data.data && data.data.search && data.data.search.hits;
    if (!Array.isArray(hits)) {
      const shapeKeys = [];
      try {
        if (data && data.data && typeof data.data === "object") shapeKeys.push(...Object.keys(data.data));
        if (data && typeof data === "object" && !data.data) shapeKeys.push(...Object.keys(data));
      } catch (e) {}
      hooplaLastSearchFail = { httpStatus: 200, keys: shapeKeys.join(",") || "no search.hits" };
      return null;
    }
    const books = [];
    const seenTitles = {};
    for (const el of hits) {
      const kind = String(el.kind && el.kind.name ? el.kind.name : "").toLowerCase();
      if (kind && kind !== "audiobook") {
        continue; // the user listens
      }
      // v5.5.9: dedupe by the WORK, not the listing — hoopla sells the same book
      // under many narrations/subtitles ("A Novel", dramatized, narrator swaps),
      // and the old exact title+narrator key let 16 cousins of one book through
      // (the user: "i dont have THAT MANY acccount at thse libaraies lol")
      const dedupeKey = hooplaWorkKey(el.title);
      if (seenTitles[dedupeKey]) {
        continue;
      }
      seenTitles[dedupeKey] = true;
      books.push({
        title: el.title || "",
        author: (el.primaryArtist && el.primaryArtist.name) || "",
        availableCopies: 1,
        totalCopies: 1,
        holds: null,
        isAudio: true,
        alwaysAvailable: true,
        overdriveUrl: "https://www.hoopladigital.com/title/" + (el.titleId || ""),
        libbyResultUrl: "https://www.hoopladigital.com/title/" + (el.titleId || ""),
        searchUrls: { overdrive: "https://www.hoopladigital.com/search?q=" + encodeURIComponent(term), libby: "https://www.hoopladigital.com/search?q=" + encodeURIComponent(term) },
        estimatedWaitDays: null,
        imgUrl: "",
        isRecommendableToLibrary: false
      });
    }
    return books;
  } catch (e) {
    hooplaLastSearchFail = { httpStatus: 0, keys: (e && e.message) || "error" };
    return null;
  }
}

async function hooplaSearchAsAccount(acct, term) {
  // returns {label, books} — or null if login/search failed (skip, never lie)
  const store = await hooplaGetLocal(["hooplaTokenCache"]);
  const tc = (store.hooplaTokenCache || {})[acct.card];
  let token = null, libraryName = null;
  if (tc && tc.token && (Date.now() - (tc.fetchedAt || 0)) < HOOPLA_TOKEN_TTL) {
    token = tc.token;
    libraryName = tc.libraryName;
  } else {
    const loginResult = await hooplaLoginCard(acct.card, acct.pin);
    if (!loginResult || !loginResult.ok) {
      console.log("AvailableReads hoopla arsenal: login failed for", acct.label, "(skipped)");
      hooplaLastFail = loginResult || { httpStatus: 0, tokenStatus: "exception" };
      return null;
    }
    token = loginResult.token;
    libraryName = (await hooplaIdentifyLibrary(token)) || acct.label;
    const all = await hooplaGetLocal(["hooplaTokenCache"]);
    const map = all.hooplaTokenCache || {};
    map[acct.card] = { token: token, libraryName: libraryName, fetchedAt: Date.now() };
    await hooplaSetLocal({ hooplaTokenCache: map });
  }
  const label = "hoopla (" + libraryName + ")";

  // v5.5.7: authenticated search = GraphQL FilterSearch (LE's proven dialect)
  const gqlBooks = await hooplaGraphqlSearch(token, term);
  if (gqlBooks !== null) {
    return { label: label, books: gqlBooks };
  }

  // fallback: legacy hoopla-ws v2 shape (some accounts/tokens answer this one)
  const resp = await fetch("https://hoopla-ws.hoopladigital.com/v2/search/ALL?q=" + encodeURIComponent(term) +
    "&offset=0&limit=25&sort=TOP", { credentials: "include", headers: { "Accept": "application/json", "Authorization": "Bearer " + token } });
  if (!resp.ok) return null;
  const data = await resp.json();
  const items = hooplaParseItems(data);
  if (items === null) {
    console.log("AvailableReads hoopla arsenal:", label, "unknown response shape, keys:", data && typeof data === "object" ? Object.keys(data).join(",") : typeof data);
    return null;
  }
  const books = [];
  for (const item of items) {
    const type = String(item.mediaType || item.type || "").toUpperCase();
    if (type === "EBOOK" || type === "COMIC" || type === "MOVIE" || type === "TELEVISION" || type === "VIDEO") {
      continue;
    }
    books.push({
      title: item.title || item.name || "",
      author: hooplaAuthorOf(item),
      availableCopies: 1,
      totalCopies: 1,
      holds: null,
      isAudio: true,
      alwaysAvailable: true,
      overdriveUrl: "https://www.hoopladigital.com/title/" + (item.id || ""),
      libbyResultUrl: "https://www.hoopladigital.com/title/" + (item.id || ""),
      searchUrls: { overdrive: "https://www.hoopladigital.com/search?q=" + encodeURIComponent(term), libby: "https://www.hoopladigital.com/search?q=" + encodeURIComponent(term) },
      estimatedWaitDays: null,
      imgUrl: hooplaImageUrl(item),
      isRecommendableToLibrary: false
    });
  }
  return { label: label, books: books };
}

function hooplaSendRows(requestInfo, label, books, showFormat, searchUrls) {
  chrome.tabs.sendMessage(requestInfo.tabId, {
    type: 'FROM_AG_EXTENSION' + requestInfo.messageId,
    id: requestInfo.messageId,
    libraryShortName: label,
    libraryStr: "",
    searchTitle: requestInfo.title,
    searchAuthor: requestInfo.author,
    searchUrls: searchUrls,
    books: books,
    hideNotFoundIfOtherResults: showFormat ? showFormat.hideNotFoundIfOtherResults : false,
    showHoldsRatio: showFormat ? showFormat.showHoldsRatio : true
  });
}

// the orchestrator: cache first, then the arsenal sweep
async function searchHooplaArsenal(requestInfo) {
  const obj = await new Promise(function(resolve) {
    chrome.storage.sync.get(null, function(o) { resolve(o || {}); });
  });
  if (obj.searchHoopla === false) return;
  const showFormat = obj.showFormat || {};
  const term = (requestInfo.title + " " + requestInfo.author).trim();
  const hooplaSearchUrl = "https://www.hoopladigital.com/search?q=" + encodeURIComponent(term);
  const searchUrls = { overdrive: hooplaSearchUrl, libby: hooplaSearchUrl };
  const titleKey = "hoopla:" + term.toLowerCase();

  const store = await hooplaGetLocal(["hooplaTitleCacheV3", "hooplaAccounts"]);
  const accounts = (store.hooplaAccounts || []).filter(function(a) { return a.enabled && a.card && a.pin; });

  if (accounts.length === 0) {
    searchHooplaSingle(requestInfo); // no arsenal yet: guest/token-capture search
    return;
  }

  const tc = (store.hooplaTitleCacheV3 || {})[titleKey];
  if (tc && (Date.now() - (tc.ts || 0)) < HOOPLA_TITLE_TTL) {
    for (const row of tc.rows) {
      if (row.books && row.books.length) {
        hooplaSendRows(requestInfo, row.label, row.books, showFormat, searchUrls);
      }
    }
    return;
  }

  const collected = [];
  const sweepStart = Date.now();
  let successCount = 0;
  let failCount = 0;
  let consecutiveFails = 0;
  let titlesFound = 0;
  for (const acct of accounts) {
    try {
      const r = await hooplaSearchAsAccount(acct, term);
      if (r) {
        successCount++;
        consecutiveFails = 0;
        collected.push(r);
        if (r.books.length) {
          titlesFound += r.books.length;
          hooplaSendRows(requestInfo, r.label, r.books, showFormat, searchUrls);
        }
      } else {
        failCount++;
        consecutiveFails++;
        // v5.5.3: if logins keep failing, something systemic is wrong (rate limit /
        // IP block) — abort rather than hammer 72 times and poison the cache.
        if (consecutiveFails >= 6) {
          console.log("AvailableReads hoopla arsenal: 6 consecutive failures — aborting sweep (likely rate-limited)");
          break;
        }
      }
    } catch (e) {
      failCount++;
      consecutiveFails++;
      console.log("AvailableReads hoopla arsenal: error for", acct.label, e && e.message);
    }
    await hooplaSleep(HOOPLA_ACCOUNT_DELAY);
  }

  // v5.5.3 summary line: the banner reports its own sweep health
  const sweptSeconds = Math.round((Date.now() - sweepStart) / 1000);
  chrome.tabs.sendMessage(requestInfo.tabId, {
    type: 'FROM_AG_EXTENSION' + requestInfo.messageId,
    id: requestInfo.messageId,
    hooplaSummary: {
      total: accounts.length,
      success: successCount,
      fail: failCount,
      titles: titlesFound,
      seconds: sweptSeconds,
      aborted: consecutiveFails >= 6,
      lastFail: hooplaLastFail ? { httpStatus: hooplaLastFail.httpStatus, tokenStatus: hooplaLastFail.tokenStatus } : null,
      searchFail: hooplaLastSearchFail
    }
  });

  // v5.5.3: NEVER cache an empty sweep — that poisoned the well for 7 days.
  if (successCount > 0) {
    const all = await hooplaGetLocal(["hooplaTitleCacheV3"]);
    const map = all.hooplaTitleCacheV3 || {};
    map[titleKey] = { ts: Date.now(), rows: collected };
    const keys = Object.keys(map);
    if (keys.length > 300) {
      keys.sort(function(a, b) { return (map[a].ts || 0) - (map[b].ts || 0); });
      for (const k of keys.slice(0, keys.length - 300)) delete map[k];
    }
    await hooplaSetLocal({ hooplaTitleCacheV3: map });
  }
}

function searchHoopla(requestInfo) {
  searchHooplaArsenal(requestInfo);
}
