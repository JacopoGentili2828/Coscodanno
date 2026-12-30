// One party, one row. The game engine updates a whole turn atomically.
function createStore(pool) {
  async function initialize(initial, keys) {
    await pool.query(`CREATE TABLE IF NOT EXISTS coscodanno_party (
      id integer PRIMARY KEY CHECK (id = 1),
      party json NOT NULL,
      push_state json NOT NULL,
      saved_at timestamptz NOT NULL DEFAULT now()
    )`);
    await pool.query(
      'INSERT INTO coscodanno_party (id,party,push_state) VALUES (1,$1,$2) ON CONFLICT (id) DO NOTHING',
      [JSON.stringify(initial), JSON.stringify({keys,subscriptions:{}})]
    );
    const row = await read();
    if (!row.party?.config || !row.push_state?.keys?.privateKey || !row.push_state?.subscriptions) {
      throw Error('Archivio della festa incompleto.');
    }
    return row;
  }
  async function read() {
    const {rows} = await pool.query('SELECT party,push_state,saved_at FROM coscodanno_party WHERE id=1');
    if (!rows.length) throw Error('Festa non trovata.');
    return rows[0];
  }
  async function snapshot() {
    const {rows} = await pool.query('SELECT party,saved_at FROM coscodanno_party WHERE id=1');
    if (!rows.length) throw Error('Festa non trovata.');
    return rows[0];
  }
  async function change(callback) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const {rows} = await client.query('SELECT party,push_state,saved_at FROM coscodanno_party WHERE id=1 FOR UPDATE');
      const row = rows[0];
      if (!row) throw Error('Festa non trovata.');
      const oldParty = JSON.stringify(row.party);
      const oldPush = JSON.stringify(row.push_state);
      const result = callback(row.party,row.push_state);
      const party = JSON.stringify(row.party);
      const push = JSON.stringify(row.push_state);
      if (party !== oldParty || push !== oldPush) {
        await client.query('UPDATE coscodanno_party SET party=$1,push_state=$2,saved_at=now() WHERE id=1',[party,push]);
      }
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(()=>{});
      throw error;
    } finally { client.release(); }
  }
  return {initialize,read,snapshot,change};
}

function connect(url) {
  const {Pool} = require('pg');
  const pool = new Pool({connectionString:url,max:5,connectionTimeoutMillis:5000,idleTimeoutMillis:30000,
    statement_timeout:8000,application_name:'coscodanno'});
  pool.on('error',()=>console.warn('Connessione PostgreSQL interrotta. Riconnessione alla prossima richiesta.'));
  return createStore(pool);
}
module.exports = {createStore,connect};
