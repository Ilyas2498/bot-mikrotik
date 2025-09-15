/**
 * routes.js
 * Handles incoming Telegram updates (webhook) and dispatches commands.
 */

const logger = require('./logger');
const mikrotik = require('./mikrotik');

const ADMIN_LIST = (process.env.ADMIN_CHAT_ID || '').split(',').map(s => s.trim()).filter(Boolean).map(Number);

function isAdmin(chatId) {
  return ADMIN_LIST.includes(Number(chatId));
}

async function handleUpdate(bot, update) {
  // bot.processUpdate can be used, but we implement handling here to log easily
  const msg = update.message || update.callback_query && update.callback_query.message;
  if (!msg) {
    logger.warn({ update }, 'No message in update');
    return;
  }
  const chatId = msg.chat.id;
  const text = (msg.text || '').trim();
  logger.info({ chatId, text }, 'Incoming message');

  // simple command parser
  if (text.startsWith('/start')) {
    await bot.sendMessage(chatId, 'Halo! Bot MikroTik siap. Kirim /help untuk daftar perintah.');
    return;
  }
  if (text.startsWith('/help')) {
    const help = [
      '/status - lihat resource router',
      '/interfaces - daftar interface',
      '/if <name> - detail interface',
      '/address - daftar ip address',
      '/hotspot list|add|del',
      '/pppoe list|add|del',
      '/dhcp leases|static|static_add|static_del',
      '/static list|add|del',
      '/create_hotspot interface=<if> address=<ip/mask> pool=<start>-<end>',
      '/create_dhcp interface=<if> pool=<start>-<end> gateway=<gw>',
      '/reboot - admin only',
      '/run <raw command> - admin only'
    ].join('\n');
    await bot.sendMessage(chatId, help);
    return;
  }

  // non-admin attempts to run admin commands are blocked
  const adminOnlyCommands = ['/reboot', '/run', '/hotspot add', '/hotspot del', '/pppoe add', '/pppoe del', '/dhcp static_add', '/dhcp static_del', '/static add', '/static del', '/create_hotspot', '/create_dhcp'];
  for (const c of adminOnlyCommands) {
    if (text.startsWith(c) && !isAdmin(chatId)) {
      await bot.sendMessage(chatId, 'Perintah ini hanya untuk admin.');
      logger.warn({ chatId, text }, 'Blocked non-admin');
      return;
    }
  }

  try {
    if (text === '/status') {
      const res = await mikrotik.systemResource();
      const reply = `Uptime: ${res.uptime || '-'}\nCPU: ${res.cpu || '-'}%\nMem free: ${res['free-memory'] || '-'}\n`;
      await bot.sendMessage(chatId, reply);
      return;
    }
    if (text === '/interfaces') {
      const list = await mikrotik.interfaces();
      const lines = (list || []).map(i => `${i.name} - ${ (i.running==='true' || i.running===true) ? 'UP' : 'DOWN' } - RX:${i['rx-byte']||0} TX:${i['tx-byte']||0}`).slice(0,200).join('\n');
      await bot.sendMessage(chatId, lines || 'No interfaces');
      return;
    }
    if (text.startsWith('/if ')) {
      const name = text.split(/\s+/)[1];
      const a = await mikrotik.interfaces();
      const found = (a || []).find(x => x.name === name);
      if (!found) return bot.sendMessage(chatId, `Interface ${name} tidak ditemukan`);
      const r = `Interface ${found.name}\nStatus: ${(found.running==='true'||found.running===true)?'UP':'DOWN'}\nRX:${found['rx-byte']||0}\nTX:${found['tx-byte']||0}`;
      await bot.sendMessage(chatId, r);
      return;
    }
    if (text === '/address') {
      const addrs = await mikrotik.addresses();
      const lines = (addrs || []).map(a => `${a.address} - ${a.interface}`).slice(0,200).join('\n');
      await bot.sendMessage(chatId, lines || 'No addresses');
      return;
    }

    // hotspot
    if (text.startsWith('/hotspot')) {
      const parts = text.split(/\s+/).slice(1);
      const cmd = parts[0] || 'list';
      if (cmd === 'list') {
        const res = await mikrotik.hotspot_list();
        const out = (res || []).map(r=>`${r.name} - profile:${r.profile||'-'} - disabled:${r.disabled||'no'}`).slice(0,200).join('\n');
        await bot.sendMessage(chatId, out || 'No hotspot users');
        return;
      }
      if (cmd === 'add') {
        const [name, pass, profile] = parts.slice(1);
        if (!name || !pass) return bot.sendMessage(chatId, 'Usage: /hotspot add <username> <password> [profile]');
        await mikrotik.hotspot_add(name, pass, profile);
        await bot.sendMessage(chatId, `Hotspot user ${name} added`);
        return;
      }
      if (cmd === 'del' || cmd==='remove') {
        const [name] = parts.slice(1);
        if (!name) return bot.sendMessage(chatId, 'Usage: /hotspot del <username>');
        await mikrotik.hotspot_del(name);
        await bot.sendMessage(chatId, `Hotspot user ${name} removed`);
        return;
      }
    }

    // pppoe
    if (text.startsWith('/pppoe')) {
      const parts = text.split(/\s+/).slice(1);
      const cmd = parts[0] || 'list';
      if (cmd === 'list') {
        const res = await mikrotik.pppoe_list();
        const out = (res||[]).map(r=>`${r.name} - service:${r.service||'-'} - disabled:${r.disabled||'no'}`).slice(0,200).join('\n');
        await bot.sendMessage(chatId, out || 'No pppoe secrets');
        return;
      }
      if (cmd === 'add') {
        const [name, pass, profile] = parts.slice(1);
        if (!name || !pass) return bot.sendMessage(chatId, 'Usage: /pppoe add <username> <password> [profile]');
        await mikrotik.pppoe_add(name, pass, profile);
        await bot.sendMessage(chatId, `PPPoE user ${name} added`);
        return;
      }
      if (cmd === 'del') {
        const [name] = parts.slice(1);
        if (!name) return bot.sendMessage(chatId, 'Usage: /pppoe del <username>');
        await mikrotik.pppoe_del(name);
        await bot.sendMessage(chatId, `PPPoE user ${name} removed`);
        return;
      }
    }

    // dhcp
    if (text.startsWith('/dhcp')) {
      const parts = text.split(/\s+/).slice(1);
      const cmd = parts[0] || 'leases';
      if (cmd === 'leases') {
        const res = await mikrotik.dhcp_leases();
        const out = (res||[]).map(r=>`${r.address} - mac:${r['mac-address']||'-'} - active:${r.active||'no'}`).slice(0,200).join('\n');
        await bot.sendMessage(chatId, out || 'No dhcp leases');
        return;
      }
      if (cmd === 'static') {
        const res = await mikrotik.dhcp_static_list();
        const out = (res||[]).map(r=>`${r.address} - mac:${r['mac-address']||'-'} - comment:${r.comment||'-'}`).slice(0,200).join('\n');
        await bot.sendMessage(chatId, out || 'No static dhcp entries');
        return;
      }
      if (cmd === 'static_add') {
        const [mac, address, ...rest] = parts.slice(1);
        if (!mac || !address) return bot.sendMessage(chatId, 'Usage: /dhcp static_add <mac> <address> [comment]');
        const comment = rest.join(' ') || undefined;
        await mikrotik.dhcp_static_add(mac, address, comment);
        await bot.sendMessage(chatId, `DHCP static ${address} for MAC ${mac} added`);
        return;
      }
      if (cmd === 'static_del') {
        const [which] = parts.slice(1);
        if (!which) return bot.sendMessage(chatId, 'Usage: /dhcp static_del <mac|address>');
        await mikrotik.dhcp_static_del(which);
        await bot.sendMessage(chatId, `DHCP static ${which} removed`);
        return;
      }
    }

    // static ip
    if (text.startsWith('/static')) {
      const parts = text.split(/\s+/).slice(1);
      const cmd = parts[0] || 'list';
      if (cmd === 'list') {
        const res = await mikrotik.staticip_list();
        const out = (res||[]).map(r=>`${r.address} - interface:${r.interface||'-'}`).slice(0,200).join('\n');
        await bot.sendMessage(chatId, out || 'No static ip');
        return;
      }
      if (cmd === 'add') {
        const [address, iface] = parts.slice(1);
        if (!address || !iface) return bot.sendMessage(chatId, 'Usage: /static add <address/mask> <interface>');
        await mikrotik.staticip_add(address, iface);
        await bot.sendMessage(chatId, `Static IP ${address} added on ${iface}`);
        return;
      }
      if (cmd === 'del' || cmd==='remove') {
        const [address] = parts.slice(1);
        if (!address) return bot.sendMessage(chatId, 'Usage: /static del <address>');
        await mikrotik.staticip_del(address);
        await bot.sendMessage(chatId, `Static IP ${address} removed`);
        return;
      }
    }

    // create hotspot/dhcp auto helpers
    if (text.startsWith('/create_hotspot')) {
      // parse key=value pairs
      const args = text.replace('/create_hotspot','').trim().split(/\s+/).filter(Boolean);
      const opts = {};
      args.forEach(a=>{ const [k,v]=a.split('='); if(k && v) opts[k]=v; });
      const { interface: ifname, address, pool } = opts;
      if (!ifname || !address || !pool) return bot.sendMessage(chatId, 'Usage: /create_hotspot interface=<if> address=<ip/mask> pool=<start>-<end>');
      const [poolStart,poolEnd] = pool.split('-');
      const res = await mikrotik.create_hotspot(ifname, address, poolStart, poolEnd, opts.dns);
      await bot.sendMessage(chatId, `Hotspot created (pool ${res.poolName}). Please review config manually for full features.`);
      return;
    }
    if (text.startsWith('/create_dhcp')) {
      const args = text.replace('/create_dhcp','').trim().split(/\s+/).filter(Boolean);
      const opts = {};
      args.forEach(a=>{ const [k,v]=a.split('='); if(k && v) opts[k]=v; });
      const { interface: ifname, pool, gateway } = opts;
      if (!ifname || !pool || !gateway) return bot.sendMessage(chatId, 'Usage: /create_dhcp interface=<if> pool=<start>-<end> gateway=<gw>');
      const [poolStart,poolEnd] = pool.split('-');
      const res = await mikrotik.create_dhcp_server(ifname, poolStart, poolEnd, gateway);
      await bot.sendMessage(chatId, `DHCP server created (pool ${res.poolName}). Please review manually.`);
      return;
    }

    // reboot and run (admin only)
    if (text === '/reboot') {
      await mikrotik.run_raw('/system/reboot');
      await bot.sendMessage(chatId, 'Reboot command sent to router.');
      return;
    }
    if (text.startsWith('/run ')) {
      const cmd = text.replace('/run ','').trim();
      const res = await mikrotik.run_raw(cmd);
      await bot.sendMessage(chatId, `Result:\n${JSON.stringify(res)}`);
      return;
    }

    // unknown
    await bot.sendMessage(chatId, 'Perintah tidak dikenal. Ketik /help');
  } catch (err) {
    logger.error({ err, chatId, text }, 'Command handler error');
    try { await bot.sendMessage(chatId, `Error: ${err.message || err}`); } catch(e){}
  }
}

module.exports = { handleUpdate };
