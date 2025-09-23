const SAMPLE_CSV = `id,address,latitude,longitude,date,measurement_type,value,user_id,visibility
m-bergweg-2024-05-temp,Bergweg 45,51.9306,4.4772,2024-05-01,Temperature,20.4,owner_alex,public
m-bergweg-2024-05-humidity,Bergweg 45,51.9306,4.4772,2024-05-01,Humidity,52,owner_alex,public
m-bergweg-2024-06-temp,Bergweg 45,51.9306,4.4772,2024-06-01,Temperature,21.1,owner_alex,public
m-bergweg-2024-06-co2,Bergweg 45,51.9306,4.4772,2024-06-01,CO2,645,owner_alex,private
m-bergweg-2024-07-temp,Bergweg 45,51.9306,4.4772,2024-07-01,Temperature,22.3,owner_alex,public
m-bergweg-2024-07-humidity,Bergweg 45,51.9306,4.4772,2024-07-01,Humidity,55,owner_alex,public
m-noordsingel-2024-05-temp,Noordsingel 189,51.9318,4.4807,2024-05-10,Temperature,19.6,owner_fatima,public
m-noordsingel-2024-05-pm25,Noordsingel 189,51.9318,4.4807,2024-05-10,PM2.5,12,owner_fatima,public
m-noordsingel-2024-06-temp,Noordsingel 189,51.9318,4.4807,2024-06-10,Temperature,20.4,owner_fatima,public
m-noordsingel-2024-06-noise,Noordsingel 189,51.9318,4.4807,2024-06-10,Noise,48,owner_fatima,private
m-noordsingel-2024-07-temp,Noordsingel 189,51.9318,4.4807,2024-07-10,Temperature,21.5,owner_fatima,public
m-noordsingel-2024-07-pm25,Noordsingel 189,51.9318,4.4807,2024-07-10,PM2.5,10,owner_fatima,public
m-bentinck-2024-05-temp,Bentinckstraat 62,51.9254,4.4498,2024-05-05,Temperature,20.1,owner_alex,private
m-bentinck-2024-06-temp,Bentinckstraat 62,51.9254,4.4498,2024-06-05,Temperature,21.0,owner_alex,private
m-bentinck-2024-06-co2,Bentinckstraat 62,51.9254,4.4498,2024-06-05,CO2,690,owner_alex,private
m-eudokiaplein-2024-05-temp,Eudokiaplein 8,51.9279,4.4779,2024-05-12,Temperature,19.9,owner_fatima,public
m-eudokiaplein-2024-05-humidity,Eudokiaplein 8,51.9279,4.4779,2024-05-12,Humidity,58,owner_fatima,public
m-eudokiaplein-2024-06-temp,Eudokiaplein 8,51.9279,4.4779,2024-06-12,Temperature,20.8,owner_fatima,public
m-eudokiaplein-2024-06-humidity,Eudokiaplein 8,51.9279,4.4779,2024-06-12,Humidity,57,owner_fatima,private
m-eudokiaplein-2024-07-temp,Eudokiaplein 8,51.9279,4.4779,2024-07-12,Temperature,21.6,owner_fatima,public
m-eudokiaplein-2024-07-humidity,Eudokiaplein 8,51.9279,4.4779,2024-07-12,Humidity,55,owner_fatima,public`;

const measurements = parseCsv(SAMPLE_CSV);
const tokens = new Map();

const ACCOUNTS = {
  alex: {
    password: 'harborlight',
    role: 'owner',
    userId: 'owner_alex',
    displayName: 'Alex van Dijk'
  },
  fatima: {
    password: 'greenhaven',
    role: 'owner',
    userId: 'owner_fatima',
    displayName: 'Fatima el Amrani'
  },
  public: {
    password: 'openrotterdam',
    role: 'public',
    displayName: 'Rotterdam citizen'
  }
};

export default {
  async fetch(request, env) {
    const corsHeaders = buildCorsHeaders(env);
    pruneExpiredTokens();

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);

    if (url.pathname === '/' && request.method === 'GET') {
      return withCors(
        new Response(
          JSON.stringify({
            name: 'Rotterdam North Community Science API',
            endpoints: ['/login', '/session', '/measurements', '/visibility']
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        ),
        corsHeaders
      );
    }

    if (url.pathname === '/login' && request.method === 'POST') {
      return withCors(await handleLogin(request), corsHeaders);
    }

    if (url.pathname === '/session' && request.method === 'GET') {
      return withCors(await handleSession(request), corsHeaders);
    }

    if (url.pathname === '/measurements' && request.method === 'GET') {
      return withCors(await handleMeasurements(request), corsHeaders);
    }

    if (url.pathname === '/visibility' && request.method === 'POST') {
      return withCors(await handleVisibilityUpdate(request), corsHeaders);
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return withCors(new Response('ok', { status: 200 }), corsHeaders);
    }

    return withCors(new Response('Not found', { status: 404 }), corsHeaders);
  }
};

function buildCorsHeaders(env) {
  const origin = env && env.ALLOWED_ORIGIN ? env.ALLOWED_ORIGIN : '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Max-Age': '86400'
  };
}

function withCors(response, corsHeaders) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders)) {
    headers.set(key, value);
  }
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, headers });
}

async function handleLogin(request) {
  try {
    const body = await request.json();
    const username = String(body.username ?? '').trim().toLowerCase();
    const password = String(body.password ?? '').trim();

    const account = ACCOUNTS[username];
    if (!account || account.password !== password) {
      return new Response(JSON.stringify({ message: 'Invalid username or password' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const token = crypto.randomUUID();
    const expiresAt = Date.now() + 1000 * 60 * 60 * 2; // 2 hours
    tokens.set(token, {
      token,
      username,
      role: account.role,
      userId: account.userId ?? null,
      displayName: account.displayName,
      expiresAt
    });

    return new Response(
      JSON.stringify({
        token,
        role: account.role,
        userId: account.userId ?? null,
        displayName: account.displayName
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    return new Response(JSON.stringify({ message: 'Malformed request body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

async function handleSession(request) {
  const session = getSessionFromRequest(request.headers.get('Authorization'));
  if (!session) {
    return new Response(JSON.stringify({ message: 'Unauthenticated' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return new Response(
    JSON.stringify({
      token: session.token,
      role: session.role,
      userId: session.userId,
      displayName: session.displayName
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

async function handleMeasurements(request) {
  const url = new URL(request.url);
  const scope = url.searchParams.get('scope') ?? 'public';
  const session = getSessionFromRequest(request.headers.get('Authorization'));

  let rows;
  if (scope === 'public') {
    rows = measurements.filter((row) => row.visibility === 'public');
  } else if (scope === 'owner') {
    if (!session || session.role !== 'owner') {
      return new Response(JSON.stringify({ message: 'Owner authentication required' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    rows = measurements.filter((row) => row.user_id === session.userId);
  } else if (scope === 'all') {
    if (!session || session.role !== 'owner') {
      return new Response(JSON.stringify({ message: 'Unauthorized scope' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    rows = measurements.slice();
  } else {
    return new Response(JSON.stringify({ message: 'Unknown scope' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const csv = toCsv(rows);
  return new Response(csv, {
    status: 200,
    headers: { 'Content-Type': 'text/csv; charset=utf-8' }
  });
}

async function handleVisibilityUpdate(request) {
  const session = getSessionFromRequest(request.headers.get('Authorization'));
  if (!session || session.role !== 'owner') {
    return new Response(JSON.stringify({ message: 'Owner authentication required' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  let body;
  try {
    body = await request.json();
  } catch (error) {
    return new Response(JSON.stringify({ message: 'Malformed request body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const measurementId = String(body.measurementId ?? '').trim();
  const visibility = String(body.visibility ?? '').trim().toLowerCase();

  if (!measurementId || !['public', 'private'].includes(visibility)) {
    return new Response(JSON.stringify({ message: 'Invalid payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const record = measurements.find((row) => row.id === measurementId);
  if (!record) {
    return new Response(JSON.stringify({ message: 'Measurement not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  if (record.user_id !== session.userId) {
    return new Response(JSON.stringify({ message: 'You do not manage this property' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  record.visibility = visibility;

  return new Response(JSON.stringify({ message: 'Visibility updated', record }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
}

function getSessionFromRequest(header) {
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  const session = tokens.get(token);
  if (!session) {
    return null;
  }
  if (session.expiresAt <= Date.now()) {
    tokens.delete(token);
    return null;
  }
  return session;
}

function pruneExpiredTokens() {
  const now = Date.now();
  for (const [token, session] of tokens.entries()) {
    if (session.expiresAt <= now) {
      tokens.delete(token);
    }
  }
}

function parseCsv(csv) {
  const lines = csv.trim().split(/\r?\n/);
  const headers = lines.shift().split(',');
  return lines.map((line) => {
    const values = line.split(',');
    const record = {};
    headers.forEach((header, index) => {
      record[header] = values[index];
    });
    record.latitude = parseFloat(record.latitude);
    record.longitude = parseFloat(record.longitude);
    record.value = Number(record.value);
    return record;
  });
}

function toCsv(rows) {
  const headers = ['id', 'address', 'latitude', 'longitude', 'date', 'measurement_type', 'value', 'user_id', 'visibility'];
  const headerLine = headers.join(',');
  const bodyLines = rows.map((row) =>
    headers
      .map((header) => String(row[header] ?? ''))
      .map((value) => value.includes(',') ? `"${value}"` : value)
      .join(',')
  );
  return [headerLine, ...bodyLines].join('\n');
}
