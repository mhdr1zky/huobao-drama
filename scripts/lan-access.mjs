import { once } from 'node:events';
import { createServer } from 'node:http';
import { BlockList } from 'node:net';
import { networkInterfaces } from 'node:os';
import ciao from '@homebridge/ciao';
import { createProxyServer } from 'httpxy';

const hostname = 'aivideo.local';
const localPort = Number(process.argv[3] || 80);
const proxy = createProxyServer({ target: `http://127.0.0.1:${Number(process.argv[2])}` });
const allowedInterfaces = new Set(JSON.parse(process.env.HUOBAO_LAN_INTERFACES || '[]'));
const privateAddresses = new BlockList();
privateAddresses.addSubnet('10.0.0.0', 8);
privateAddresses.addSubnet('172.16.0.0', 12);
privateAddresses.addSubnet('192.168.0.0', 16);

function lanInterfaces() {
  return Object.entries(networkInterfaces())
    .filter(([name]) => allowedInterfaces.has(name))
    .flatMap(([name, addresses]) => addresses
      .filter(({ internal, family, address, cidr }) =>
        !internal && family === 'IPv4' && cidr && privateAddresses.check(address)
      ).map((address) => ({ ...address, name })));
}

function isLocalConnection({ localAddress, remoteAddress }) {
  if (remoteAddress === '127.0.0.1' && localAddress === '127.0.0.1') return true;
  if (!remoteAddress || !privateAddresses.check(remoteAddress)) return false;
  const adapter = lanInterfaces().find(({ address }) => address === localAddress);
  if (!adapter) return false;
  const subnet = new BlockList();
  subnet.addSubnet(adapter.address, Number(adapter.cidr.split('/')[1]));
  return subnet.check(remoteAddress);
}

function allowRequest(request) {
  const host = request.headers.host?.toLowerCase();
  const names = [hostname, request.socket.localAddress];
  if (!names.some((name) => host === name || host === `${name}:${localPort}`)) return false;
  if (request.headers.origin && request.headers.origin !== `http://${host}`) return false;
  return request.url?.startsWith('/') && !request.url.startsWith('//');
}

const server = createServer(async (request, response) => {
  if (!allowRequest(request)) {
    response.writeHead(403).end('Permintaan LAN ditolak.');
    return;
  }
  try {
    await proxy.web(request, response);
  } catch {
    if (response.headersSent) response.destroy();
    else response.writeHead(502).end('Frontend belum siap.');
  }
});
server.on('connection', (socket) => {
  if (!isLocalConnection(socket)) socket.destroy();
});
server.on('upgrade', (request, socket, head) => {
  if (!allowRequest(request)) return socket.destroy();
  void proxy.ws(request, socket, {}, head).catch(() => socket.destroy());
});

const listening = once(server, 'listening');
server.listen(localPort, '0.0.0.0');
await listening;

const interfaces = [...new Set(lanInterfaces().map(({ name }) => name))];
if (interfaces.length === 0) {
  console.warn('mDNS belum aktif. Sambungkan PC ke LAN IPv4 dan mulai ulang aplikasi.');
} else {
  const responder = ciao.getResponder({ interface: interfaces, disableIpv6: true });
  const service = responder.createService({
    name: 'Huobao Drama', hostname: 'aivideo', type: 'http', port: localPort, disabledIpv6: true,
  });
  service.on('hostname-change', () => {
    console.warn(`${hostname} sudah digunakan perangkat lain. Gunakan alamat IP PC ini.`);
    setImmediate(() => void responder.shutdown().catch(console.error));
  });
  await service.advertise().then(() => {
    if (service.getHostname() === `${hostname}.`) {
      console.log(`mDNS aktif: http://${hostname}${localPort === 80 ? '' : `:${localPort}`}`);
    }
  }).catch((error) => console.warn(`mDNS gagal: ${error.message}`));
}
