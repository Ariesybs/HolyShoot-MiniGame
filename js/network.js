const { VERSION, CARD_HASH } = require('./core/sync')

// 真机联调改为电脑的局域网地址；发布时换成已配置合法域名的 wss 地址。
const SERVER = 'ws://127.0.0.1:8787'

class Network {
  constructor(code, onPacket, onFailure) {
    this.seq = 0
    this.closed = false
    const fail = reason => {
      if (this.closed) return
      this.close()
      onFailure(reason)
    }
    this.fail = fail
    this.last = Date.now()
    const socket = this.socket = wx.connectSocket({
      url: SERVER, timeout: 6000,
      fail: () => fail('无法连接，请检查服务器地址')
    })
    socket.onOpen(() => {
      this.send({ type: code ? 'join' : 'create', version: VERSION, cardHash: CARD_HASH, code })
    })
    socket.onMessage(event => {
      if (this.closed) return
      this.last = Date.now()
      try {
        const packet = JSON.parse(event.data)
        if (packet.type === 'error') fail(packet.message)
        else onPacket(packet)
      } catch (e) {
        fail(e.message || '联机数据异常')
      }
    })
    socket.onError(() => fail('连接失败，请检查帧同步服务'))
    socket.onClose(() => fail('服务器连接已断开'))
  }

  send(packet) {
    if (!this.closed) this.socket.send({
      data: JSON.stringify(packet), fail: () => this.fail('发送失败，请重新连接')
    })
  }

  input(input) {
    this.send({ type: 'input', seq: this.seq++, input })
  }

  close() {
    this.closed = true
    if (this.socket) this.socket.close({})
  }
}

module.exports = Network
