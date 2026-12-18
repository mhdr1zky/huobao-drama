import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  detectLanAccessInfo,
  isAllowedLanOrigin,
  isPrivateLanHost,
  listLanAddresses,
} from '../src/utils/lan-info.js'

test('isPrivateLanHost and isAllowedLanOrigin allow LAN hosts and reject public hosts', () => {
  for (const host of ['localhost', '127.0.0.1', '::1', 'aivideo.local', '192.168.1.9', '10.0.0.5', '172.16.5.2', '172.31.255.1']) {
    assert.equal(isPrivateLanHost(host), true, `Expected ${host} to be private LAN host`)
  }
  for (const host of ['8.8.8.8', '172.32.0.1', '192.169.1.1', 'evil.com', '']) {
    assert.equal(isPrivateLanHost(host), false, `Expected ${host} to be rejected`)
  }

  assert.equal(isAllowedLanOrigin('http://192.168.1.9'), true)
  assert.equal(isAllowedLanOrigin('http://192.168.1.9:3013'), true)
  assert.equal(isAllowedLanOrigin('http://aivideo.local'), true)
  assert.equal(isAllowedLanOrigin('http://localhost:5679'), true)
  assert.equal(isAllowedLanOrigin('https://evil.com'), false)
  assert.equal(isAllowedLanOrigin('http://8.8.8.8:8080'), false)
  assert.equal(isAllowedLanOrigin('ftp://192.168.1.9'), false)
})

test('listLanAddresses ranks physical Wi-Fi/Ethernet adapters ahead of virtual adapters and ignores loopback', () => {
  const sample = {
    'Loopback Pseudo-Interface 1': [
      { address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' },
    ],
    'vEthernet (WSL)': [
      { address: '172.24.16.1', netmask: '255.255.240.0', family: 'IPv4', mac: '00:15:5d:00:00:01', internal: false, cidr: '172.24.16.1/20' },
    ],
    'Ethernet': [
      { address: '10.0.0.12', netmask: '255.255.255.0', family: 'IPv4', mac: '00:11:22:33:44:55', internal: false, cidr: '10.0.0.12/24' },
    ],
    'Wi-Fi': [
      { address: '192.168.1.9', netmask: '255.255.255.0', family: 'IPv4', mac: 'aa:bb:cc:dd:ee:ff', internal: false, cidr: '192.168.1.9/24' },
      { address: '192.168.1.9', netmask: '255.255.255.0', family: 'IPv4', mac: 'aa:bb:cc:dd:ee:ff', internal: false, cidr: '192.168.1.9/24' },
    ],
  } as any

  const result = listLanAddresses(sample)
  assert.deepEqual(
    result.map(item => ({ interfaceName: item.interfaceName, ip: item.ip, isVirtual: item.isVirtual })),
    [
      { interfaceName: 'Wi-Fi', ip: '192.168.1.9', isVirtual: false },
      { interfaceName: 'Ethernet', ip: '10.0.0.12', isVirtual: false },
      { interfaceName: 'vEthernet (WSL)', ip: '172.24.16.1', isVirtual: true },
    ],
  )
})

test('detectLanAccessInfo returns structured URLs and firewall helper command', async () => {
  const info = await detectLanAccessInfo('192.168.1.9:3013')
  assert.equal(info.hostname, 'aivideo.local')
  assert.ok(info.lanPort > 0)
  assert.ok(info.primaryUrl.startsWith('http://'))
  assert.ok(info.mdnsUrl.startsWith('http://aivideo.local'))
  assert.match(info.firewallCommand, /netsh advfirewall firewall add rule/)
  assert.ok(Array.isArray(info.addresses))
})
