/**
 * MikroTik helper module (node-routeros)
 * Provides connection and basic operations used by the bot.
 *
 * NOTE: This module keeps a single API connection and reconnects on failure.
 */

const RouterOS = require('node-routeros').RouterOSAPI;
const logger = require('./logger');

const HOST = process.env.MIKROTIK_HOST;
const PORT = Number(process.env.MIKROTIK_PORT || 872);
const USER = process.env.MIKROTIK_USER;
const PASS = process.env.MIKROTIK_PASS;

let api = null;

async function connect() {
  if (api) {
    try { await api.close(); } catch(e) {}
    api = null;
  }
  if (!HOST || !USER) {
    throw new Error('Missing MikroTik config in .env');
  }
  logger.info({ host: HOST }, 'Connecting to MikroTik API...');
  api = new RouterOS({
    host: HOST,
    user: USER,
    password: PASS,
    port: PORT,
    timeout: 5000
  });
  api.on('error', (err) => {
    logger.error({ err }, 'RouterOS API error');
  });
  await api.connect();
  logger.info('Connected to MikroTik');
  return api;
}

async function safeApi() {
  if (!api) {
    try {
      await connect();
    } catch (err) {
      logger.error({ err }, 'Failed connect to MikroTik');
      throw err;
    }
  }
  return api;
}

/* Read helpers */
async function systemResource() {
  const a = await safeApi();
  const res = await a.menu('/system/resource').call('print');
  return res && res[0] ? res[0] : res;
}
async function interfaces() {
  const a = await safeApi();
  return await a.menu('/interface').call('print', { '.proplist': 'name,disabled,running,rx-byte,tx-byte' });
}
async function addresses() {
  const a = await safeApi();
  return await a.menu('/ip/address').call('print', { '.proplist': 'address,interface' });
}

/* Hotspot user management */
async function hotspot_list() {
  const a = await safeApi();
  return await a.menu('/ip/hotspot/user').call('print');
}
async function hotspot_add(name, password, profile) {
  const a = await safeApi();
  return await a.menu('/ip/hotspot/user').call('add', { name, password, profile: profile || undefined });
}
async function hotspot_del(name) {
  const a = await safeApi();
  const res = await a.menu('/ip/hotspot/user').call('print', { '?name': name });
  if (!res || res.length === 0) throw new Error('Not found');
  return await a.menu('/ip/hotspot/user').call('remove', { '.id': res[0]['.id'] });
}

/* PPPoE secret management */
async function pppoe_list() {
  const a = await safeApi();
  return await a.menu('/ppp/secret').call('print');
}
async function pppoe_add(name, password, profile) {
  const a = await safeApi();
  return await a.menu('/ppp/secret').call('add', { name, password, profile: profile || undefined });
}
async function pppoe_del(name) {
  const a = await safeApi();
  const res = await a.menu('/ppp/secret').call('print', { '?name': name });
  if (!res || res.length === 0) throw new Error('Not found');
  return await a.menu('/ppp/secret').call('remove', { '.id': res[0]['.id'] });
}

/* DHCP leases & static */
async function dhcp_leases() {
  const a = await safeApi();
  return await a.menu('/ip/dhcp-server/lease').call('print');
}
async function dhcp_static_list() {
  const a = await safeApi();
  return await a.menu('/ip/dhcp-server/lease').call('print', { '?dynamic': 'false' });
}
async function dhcp_static_add(mac, address, comment) {
  const a = await safeApi();
  return await a.menu('/ip/dhcp-server/lease').call('add', { address, 'mac-address': mac, comment: comment || undefined, disabled: 'no' });
}
async function dhcp_static_del(mac_or_address) {
  const a = await safeApi();
  let res = await a.menu('/ip/dhcp-server/lease').call('print', { '?mac-address': mac_or_address });
  if (!res || res.length === 0) {
    res = await a.menu('/ip/dhcp-server/lease').call('print', { '?address': mac_or_address });
    if (!res || res.length === 0) throw new Error('Not found');
    return await a.menu('/ip/dhcp-server/lease').call('remove', { '.id': res[0]['.id'] });
  }
  return await a.menu('/ip/dhcp-server/lease').call('remove', { '.id': res[0]['.id'] });
}

/* Static IP management */
async function staticip_list() {
  const a = await safeApi();
  return await a.menu('/ip/address').call('print');
}
async function staticip_add(address, interfaceName) {
  const a = await safeApi();
  return await a.menu('/ip/address').call('add', { address, interface: interfaceName });
}
async function staticip_del(address) {
  const a = await safeApi();
  const res = await a.menu('/ip/address').call('print', { '?address': address });
  if (!res || res.length === 0) throw new Error('Not found');
  return await a.menu('/ip/address').call('remove', { '.id': res[0]['.id'] });
}

/* Auto-setup helpers (use with care) */
async function create_dhcp_server(interfaceName, poolStart, poolEnd, gateway) {
  const a = await safeApi();
  // create pool
  const poolName = `pool_${interfaceName}_${Date.now()}`;
  await a.menu('/ip/pool').call('add', { name: poolName, ranges: `${poolStart}-${poolEnd}` });
  // add dhcp network
  try { await a.menu('/ip/dhcp-server/network').call('add', { address: `${gateway.split('/')[0]||gateway}/24`, gateway: gateway }); } catch(e){}
  // add dhcp server
  await a.menu('/ip/dhcp-server').call('add', { name: `dhcp_${interfaceName}`, interface: interfaceName, address_pool: poolName });
  return { poolName };
}
async function create_hotspot(interfaceName, addressWithMask, poolStart, poolEnd, dnsName) {
  const a = await safeApi();
  // add address to interface
  await a.menu('/ip/address').call('add', { address: addressWithMask, interface: interfaceName });
  // create pool
  const poolName = `hs_pool_${interfaceName}_${Date.now()}`;
  await a.menu('/ip/pool').call('add', { name: poolName, ranges: `${poolStart}-${poolEnd}` });
  // hotspot setup (simplified)
  await a.menu('/ip/hotspot').call('add', { name: `hs_${interfaceName}`, interface: interfaceName, address_pool: poolName });
  // Note: more config (dhcp, hotspot profile, hotspot server configuration) may be required manually.
  return { poolName };
}

/* Raw run */
async function run_raw(cmd) {
  const a = await safeApi();
  const res = await a.write(cmd);
  return res;
}

/* export */
module.exports = {
  connect,
  systemResource,
  interfaces,
  addresses,
  hotspot_list,
  hotspot_add,
  hotspot_del,
  pppoe_list,
  pppoe_add,
  pppoe_del,
  dhcp_leases,
  dhcp_static_list,
  dhcp_static_add,
  dhcp_static_del,
  staticip_list,
  staticip_add,
  staticip_del,
  create_dhcp_server,
  create_hotspot,
  run_raw
};
