import { query } from './db.js';

export async function getDepartmentsWithCounts() {
  const { rows } = await query(`
    SELECT d.department_id, d.department_name, d.department_code, d.description,
           COUNT(DISTINCT u.user_id)::int AS user_count,
           COUNT(DISTINCT f.facility_id)::int AS facility_count
    FROM departments d
    LEFT JOIN app_users u ON u.department_id = d.department_id
    LEFT JOIN facilities f ON f.department_id = d.department_id
    GROUP BY d.department_id
    ORDER BY d.department_name
  `);
  return rows;
}

export async function getActiveMaintenanceStaff() {
  const { rows } = await query(`
    SELECT u.user_id, u.full_name, u.email, COALESCE(d.department_code, '-') AS department_code,
           (SELECT COUNT(*)::int FROM staff_assignments sa
             WHERE sa.staff_user_id = u.user_id
               AND sa.assignment_status = 'ACTIVE'
               AND sa.request_id IS NOT NULL) AS active_request_count
    FROM app_users u
    LEFT JOIN departments d ON d.department_id = u.department_id
    WHERE u.user_type = 'MAINTENANCE' AND u.account_status = 'ACTIVE'
    ORDER BY u.full_name
  `);
  return rows;
}

export function buildChart(points, title, caption) {
  return {
    title,
    caption,
    unit: 'requests',
    points: points.map((point, index) => ({
      ...point,
      value: Number(point.value),
      highlight: index === points.length - 1,
    })),
  };
}
