import mqtt from 'mqtt'

const FEED_URL = 'wss://mqtt.hsl.fi:443/'

export type Feed = {
  setTopics: (topics: string[]) => void
  close: () => void
}

export function openFeed(
  onMessage: (topic: string, payload: string) => void,
  onConnected: (connected: boolean) => void,
): Feed {
  const client = mqtt.connect(FEED_URL, { reconnectPeriod: 3000, resubscribe: false })
  let wanted: string[] = []

  client.on('connect', () => {
    onConnected(true)
    if (wanted.length > 0) client.subscribe(wanted)
  })
  client.on('close', () => onConnected(false))
  // A close event follows, and the client then retries by itself.
  client.on('error', (error) => console.warn('HSL feed:', error.message))
  client.on('message', (topic, payload) => onMessage(topic, payload.toString()))

  return {
    setTopics(topics) {
      const added = topics.filter((topic) => !wanted.includes(topic))
      const removed = wanted.filter((topic) => !topics.includes(topic))
      wanted = topics
      if (!client.connected) return
      if (added.length > 0) client.subscribe(added)
      if (removed.length > 0) client.unsubscribe(removed)
    },
    close() {
      client.removeAllListeners('close')
      client.end(true)
    },
  }
}
