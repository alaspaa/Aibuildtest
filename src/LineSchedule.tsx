import { useEffect, useRef } from 'react'
import type { Schedule } from './departures.ts'

const dayName = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

type Props = { schedule: Schedule; stopName: string }

/** One line's departures of the day, with a row for each hour. */
export default function LineSchedule({ schedule, stopName }: Props) {
  const { date, departures } = schedule
  const list = useRef<HTMLDivElement>(null)
  const next = departures.find(({ past }) => !past)
  const hours = [...new Set(departures.map(({ time }) => time.slice(0, 2)))]

  // Opens at the current hour. Earlier ones are a scroll away.
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('.now')
    if (row) list.current!.scrollTop = row.offsetTop - row.offsetHeight
  }, [])

  const title = `${dayName.format(new Date(date))}, ${stopName}`
  return (
    <>
      <p className="schedule-title">{title}</p>
      <div className="schedule" ref={list}>
        <table aria-label={title}>
          <tbody>
            {hours.map((hour) => (
              <tr key={hour} className={next?.time.startsWith(hour) ? 'now' : undefined}>
                <th scope="row">{hour}</th>
                <td>
                  {departures
                    .filter(({ time }) => time.startsWith(hour))
                    .map((departure) => (
                      <time
                        key={departure.time}
                        dateTime={departure.time}
                        className={departure === next ? 'next-time' : departure.past ? 'past' : ''}
                      >
                        {departure.time.slice(3)}
                      </time>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
