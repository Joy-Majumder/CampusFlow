import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sqlPath = path.join(here, '..', 'sql', '06_queries.sql');

const META = [
  {
    id: 1,
    title: 'Confirmed bookings with people and places',
    technique: 'INNER JOIN',
    description: 'Every confirmed booking with its requester, room, facility, date and purpose.',
  },
  {
    id: 2,
    title: 'Bookings with assigned equipment',
    technique: 'Multi-table JOIN',
    description: 'Confirmed bookings joined to the equipment allocated to them, with current allocation state.',
  },
  {
    id: 3,
    title: 'Maintenance requests and assigned staff',
    technique: 'Multiple JOINs',
    description: 'Open work joined to its room, facility, assigned staff member, role and department.',
  },
  {
    id: 4,
    title: 'All facilities, including those without rooms',
    technique: 'LEFT JOIN',
    description: 'A full facility list where room columns stay null when a facility has no registered rooms.',
  },
  {
    id: 5,
    title: 'Users with more than three bookings',
    technique: 'GROUP BY + HAVING',
    description: 'Groups bookings by requester and keeps only users with a count above three.',
  },
  {
    id: 6,
    title: 'Facilities with more than five confirmed bookings',
    technique: 'GROUP BY + HAVING',
    description: 'Ranks facilities by confirmed booking count and filters out low-activity facilities.',
  },
  {
    id: 7,
    title: 'Maintenance requests handled by each staff member',
    technique: 'Aggregate functions',
    description: 'Counts distinct handled requests for every maintenance staff member, split by active and completed.',
  },
  {
    id: 8,
    title: 'Users who have never made a booking',
    technique: 'NOT EXISTS',
    description: 'Finds accounts with no matching row in bookings, independent of account status.',
  },
  {
    id: 9,
    title: 'Rooms that have never been booked',
    technique: 'Correlated NOT EXISTS',
    description: 'Finds bookable rooms that do not appear in any booking request.',
  },
  {
    id: 10,
    title: 'Equipment assigned to booking #3',
    technique: 'IN subquery',
    description: 'Uses an IN subquery on booking_equipment to list the equipment for one booking.',
  },
  {
    id: 11,
    title: 'Facilities above average confirmed bookings',
    technique: 'Aggregate subquery',
    description: 'Compares each facility with the average confirmed-booking count across all facilities.',
  },
  {
    id: 12,
    title: 'Monthly booking report',
    technique: 'GROUP BY + ORDER BY',
    description: 'Monthly totals with confirmed, pending, completed and closed-out counts, highest volume first.',
  },
];

function loadSql() {
  const raw = fs.readFileSync(sqlPath, 'utf8');
  const parts = raw.split(/^-- Query (\d+):/m);
  const byId = new Map();

  for (let index = 1; index < parts.length; index += 2) {
    const id = Number(parts[index]);
    const block = parts[index + 1] || '';
    const lines = block.split('\n');
    const start = lines.findIndex((line) => /^(SELECT|WITH)\b/i.test(line.trim()));
    if (start >= 0) {
      byId.set(id, lines.slice(start).join('\n').trim().replace(/;\s*$/, ''));
    }
  }
  return byId;
}

const sqlById = loadSql();

export const reportCatalog = META.map((item) => {
  const sql = sqlById.get(item.id);
  if (!sql) throw new Error(`Query ${item.id} is missing from sql/06_queries.sql`);
  return { ...item, sql };
});

export function getReportQuery(id) {
  return reportCatalog.find((item) => item.id === Number(id));
}
