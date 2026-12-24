-- CampusFlow — realistic sample data (PostgreSQL / Neon)
-- Dates are relative to CURRENT_DATE so the dashboard stays current whenever the seed is loaded.
SET search_path TO campusflow, public;

-- 15 departments -------------------------------------------------------------
INSERT INTO departments (department_id, department_name, department_code, description) VALUES
(1, 'Computer Science & Engineering', 'CSE', 'Computing, software systems and data-driven research.'),
(2, 'Electrical & Electronic Engineering', 'EEE', 'Power, electronics, signals and communication systems.'),
(3, 'Business Administration', 'BBA', 'Management, marketing, finance and entrepreneurship.'),
(4, 'Economics', 'ECO', 'Development, public policy and quantitative economics.'),
(5, 'English', 'ENG', 'Literature, linguistics and academic writing support.'),
(6, 'Pharmacy', 'PHR', 'Pharmaceutical sciences and clinical practice.'),
(7, 'Civil & Environmental Engineering', 'CEE', 'Structures, transport, water and environmental systems.'),
(8, 'Mechanical Engineering', 'MEE', 'Thermal systems, design and manufacturing.'),
(9, 'Architecture', 'ARC', 'Architectural design, history and building technology.'),
(10, 'Law', 'LAW', 'Legal studies, advocacy and professional ethics.'),
(11, 'Mathematics & Physical Sciences', 'MAT', 'Mathematics, physics and statistics.'),
(12, 'Media Studies & Communication', 'MDS', 'Journalism, film, audio and digital storytelling.'),
(13, 'Accounting & Finance', 'ACC', 'Financial reporting, auditing and investment analysis.'),
(14, 'Public Health', 'MPH', 'Community health, epidemiology and health promotion.'),
(15, 'Student Affairs', 'SA', 'Campus life, student services and shared student spaces.');

-- 30 users: 14 students, 8 faculty, 4 administrative staff, 4 maintenance staff
-- Users 1-4 are the demo identities shown in the app switcher.

INSERT INTO app_users (user_id, department_id, full_name, email, phone, user_type, account_status, password_hash) VALUES
(1, 1, 'Nusrat Jahan', 'nusrat.jahan@uiu.ac.bd', '+8801711000101', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$S0X0faBPL6hHTLdyv8TfgA$OrarUM3aO8eTWpj/Y2/m9w6gmFR0AZrj5rR7Gh/HBRc'),
(2, 1, 'Dr. Farhan Rahman', 'farhan.rahman@uiu.ac.bd', '+8801711000102', 'FACULTY', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$cLZZzUBT+uzLCNDtkgAj4Q$AjFlfNJHdgokHlx636VQ6vjfHSbnGNtScNhFmK8c3yA'),
(3, 15, 'Sabrina Chowdhury', 'sabrina.chowdhury@uiu.ac.bd', '+8801711000103', 'ADMIN', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$GroH0t8YN0HlJMarVX5gsQ$ADctNjk90TBCIbZ/npZkVwcvowgQlGWNyJjECIXYJ8E'),
(4, 7, 'Md. Rashed Karim', 'rashed.karim@uiu.ac.bd', '+8801711000104', 'MAINTENANCE', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$Rn1nUfSJq+3Lg0lmVGNB/w$3dATQq+DgqXzLTV/5jXNsnglbXUr9HWKGv01RtgxX84'),
(5, 1, 'Tanvir Ahmed', 'tanvir.ahmed@uiu.ac.bd', '+8801711000105', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(6, 2, 'Dr. Ayesha Siddiqua', 'ayesha.siddiqua@uiu.ac.bd', '+8801711000106', 'FACULTY', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(7, 3, 'Mahmudul Hasan', 'mahmudul.hasan@uiu.ac.bd', '+8801711000107', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(8, 4, 'Farzana Akter', 'farzana.akter@uiu.ac.bd', '+8801711000108', 'FACULTY', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(9, 1, 'Imran Hossain', 'imran.hossain@uiu.ac.bd', '+8801711000109', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(10, 6, 'Sadia Islam', 'sadia.islam@uiu.ac.bd', '+8801711000110', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(11, 2, 'Rafiqul Islam', 'rafiqul.islam@uiu.ac.bd', '+8801711000111', 'MAINTENANCE', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(12, 5, 'Sharmin Sultana', 'sharmin.sultana@uiu.ac.bd', '+8801711000112', 'FACULTY', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(13, 1, 'Abdur Rahman', 'abdur.rahman@uiu.ac.bd', '+8801711000113', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(14, 9, 'Tasnim Rahman', 'tasnim.rahman@uiu.ac.bd', '+8801711000114', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(15, 8, 'Kazi Nazmul Islam', 'kazi.nazmul@uiu.ac.bd', '+8801711000115', 'FACULTY', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(16, 12, 'Jannatul Ferdous', 'jannatul.ferdous@uiu.ac.bd', '+8801711000116', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(17, 7, 'Mohammad Ali', 'mohammad.ali@uiu.ac.bd', '+8801711000117', 'MAINTENANCE', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(18, 10, 'Rehana Parvin', 'rehana.parvin@uiu.ac.bd', '+8801711000118', 'FACULTY', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(19, 13, 'Arif Mahmud', 'arif.mahmud@uiu.ac.bd', '+8801711000119', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(20, 14, 'Shahana Begum', 'shahana.begum@uiu.ac.bd', '+8801711000120', 'FACULTY', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(21, 1, 'Mehedi Hasan', 'mehedi.hasan@uiu.ac.bd', '+8801711000121', 'ADMIN', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(22, 1, 'Nahid Sultana', 'nahid.sultana@uiu.ac.bd', '+8801711000122', 'ADMIN', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(23, 3, 'Akter Hossain', 'akter.hossain@uiu.ac.bd', '+8801711000123', 'MAINTENANCE', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(24, 12, 'Rubaiya Karim', 'rubaiya.karim@uiu.ac.bd', '+8801711000124', 'STUDENT', 'INACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(25, 2, 'S. M. Jahangir Alam', 'jahangir.alam@uiu.ac.bd', '+8801711000125', 'ADMIN', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(26, 5, 'Fahmida Noor', 'fahmida.noor@uiu.ac.bd', '+8801711000126', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(27, 7, 'Rakibul Islam', 'rakibul.islam@uiu.ac.bd', '+8801711000127', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(28, 11, 'Dr. Nasrin Akter', 'nasrin.akter@uiu.ac.bd', '+8801711000128', 'FACULTY', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(29, 13, 'Sumaiya Afrin', 'sumaiya.afrin@uiu.ac.bd', '+8801711000129', 'STUDENT', 'SUSPENDED', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU'),
(30, 8, 'Sabbir Ahmed', 'sabbir.ahmed@uiu.ac.bd', '+8801711000130', 'STUDENT', 'ACTIVE', '$argon2id$v=19$m=19456,t=2,p=1$zSg4lG78UFGCLfStfi7Ytg$FBX952W7eI5i/OFqcDxsrtfXmSCKWe6b9srztmRPHJU');

-- 15 facilities --------------------------------------------------------------
INSERT INTO facilities (facility_id, department_id, facility_name, facility_type, location, description, facility_status) VALUES
(1, 1, 'CSE Innovation Centre', 'ACADEMIC', 'Ashulia Campus, Building A, Levels 3-5', 'Computing labs, project rooms and faculty offices for the CSE department.', 'ACTIVE'),
(2, 2, 'Electrical Machines Laboratory', 'LABORATORY', 'Ashulia Campus, Building B, Level 2', 'Machines, power electronics and signals teaching laboratories.', 'ACTIVE'),
(3, 15, 'UIU Central Library', 'LIBRARY', 'Ashulia Campus, Central Arcade', 'Reading halls, quiet study zones and a digital reference collection.', 'ACTIVE'),
(4, 15, 'Padma Auditorium', 'AUDITORIUM', 'Ashulia Campus, Academic Block A, Ground floor', 'A 420-seat auditorium for convocations, seminars and invited lectures.', 'ACTIVE'),
(5, 15, 'UIU Sports Complex', 'SPORTS', 'Ashulia Campus, East Grounds', 'Indoor courts, a fitness studio and changing facilities.', 'ACTIVE'),
(6, 3, 'Business Simulation Lab', 'LABORATORY', 'Ashulia Campus, Building C, Level 4', 'Analytics and simulation spaces for BBA courses and case discussions.', 'ACTIVE'),
(7, 6, 'Pharmacy Practice Lab', 'LABORATORY', 'Ashulia Campus, Building D, Level 3', 'Dispensing practice, compounding and pharmacognosy stations.', 'ACTIVE'),
(8, 7, 'Civil CAD Studio', 'LABORATORY', 'Ashulia Campus, Building B, Level 5', 'CAD workstations and surveying equipment for civil and environmental design.', 'ACTIVE'),
(9, 8, 'Thermodynamics Laboratory', 'LABORATORY', 'Ashulia Campus, Building B, Level 1', 'Heat engine, fluid mechanics and thermal systems test benches.', 'UNDER_MAINTENANCE'),
(10, 9, 'Design Studio', 'STUDIO', 'Ashulia Campus, Building E, Level 2', 'Open studio for architectural drawing, model making and critiques.', 'ACTIVE'),
(11, 10, 'Moot Court', 'ACADEMIC', 'Ashulia Campus, Building C, Level 2', 'A courtroom-style space for advocacy practice and mock hearings.', 'ACTIVE'),
(12, 12, 'Media Production Studio', 'STUDIO', 'Ashulia Campus, Building E, Level 4', 'Television studio floor with a control room and editing suites.', 'UNDER_MAINTENANCE'),
(13, 14, 'Public Health Skills Lab', 'LABORATORY', 'Ashulia Campus, Building D, Level 2', 'Demonstration and practice space for community health skills.', 'ACTIVE'),
(14, 13, 'Finance Analytics Lab', 'LABORATORY', 'Ashulia Campus, Building C, Level 5', 'Market data terminals and financial modelling workstations.', 'ACTIVE'),
(15, 5, 'English Language Centre', 'ACADEMIC', 'Ashulia Campus, Building A, Level 2', 'Language support classrooms and conversation rooms. Closed for renovation.', 'INACTIVE');

-- 30 rooms -------------------------------------------------------------------
INSERT INTO rooms (room_id, facility_id, room_number, capacity, room_type, room_status) VALUES
(1, 1, 'CSE-301', 48, 'Classroom', 'AVAILABLE'),
(2, 1, 'CSE-402', 60, 'Lecture Hall', 'AVAILABLE'),
(3, 1, 'CSE-210', 36, 'Computer Lab', 'AVAILABLE'),
(4, 1, 'CSE-305', 28, 'Seminar Room', 'AVAILABLE'),
(5, 1, 'CSE-118', 40, 'Classroom', 'AVAILABLE'),
(6, 2, 'EEE-201', 40, 'Laboratory', 'AVAILABLE'),
(7, 2, 'EEE-205', 32, 'Laboratory', 'AVAILABLE'),
(8, 2, 'EEE-210', 50, 'Seminar Room', 'AVAILABLE'),
(9, 3, 'LIB-201', 80, 'Reading Hall', 'AVAILABLE'),
(10, 3, 'LIB-204', 24, 'Quiet Study Room', 'AVAILABLE'),
(11, 3, 'LIB-301', 16, 'Digital Resource Room', 'AVAILABLE'),
(12, 4, 'AUD-100', 420, 'Auditorium', 'AVAILABLE'),
(13, 5, 'SPT-101', 120, 'Indoor Court', 'AVAILABLE'),
(14, 5, 'SPT-104', 30, 'Fitness Studio', 'AVAILABLE'),
(15, 6, 'BBA-401', 44, 'Computer Lab', 'AVAILABLE'),
(16, 6, 'BBA-405', 36, 'Case Discussion Room', 'AVAILABLE'),
(17, 6, 'BBA-302', 54, 'Seminar Room', 'AVAILABLE'),
(18, 7, 'PHR-301', 30, 'Laboratory', 'AVAILABLE'),
(19, 7, 'PHR-305', 24, 'Dispensing Practice Room', 'AVAILABLE'),
(20, 8, 'CEE-501', 36, 'CAD Studio', 'AVAILABLE'),
(21, 8, 'CEE-505', 28, 'Materials Lab', 'AVAILABLE'),
(22, 9, 'MEE-105', 30, 'Laboratory', 'MAINTENANCE'),
(23, 9, 'MEE-109', 24, 'Test Cell', 'MAINTENANCE'),
(24, 10, 'ARC-201', 40, 'Design Studio', 'AVAILABLE'),
(25, 10, 'ARC-208', 24, 'Model Workshop', 'AVAILABLE'),
(26, 11, 'LAW-202', 64, 'Moot Court', 'AVAILABLE'),
(27, 12, 'MDS-401', 35, 'Production Studio', 'MAINTENANCE'),
(28, 12, 'MDS-406', 20, 'Editing Suite', 'MAINTENANCE'),
(29, 13, 'MPH-201', 32, 'Skills Lab', 'AVAILABLE'),
(30, 14, 'ACC-501', 38, 'Analytics Lab', 'AVAILABLE');

-- 30 equipment items ---------------------------------------------------------
INSERT INTO equipment (equipment_id, room_id, equipment_name, equipment_category, serial_number, equipment_condition, equipment_status) VALUES
(1, 1, 'Epson EB-1795F Projector', 'Presentation', 'UIU-EQ-0001', 'EXCELLENT', 'AVAILABLE'),
(2, 1, 'Dell OptiPlex 7010 Instructor PC', 'Computing', 'UIU-EQ-0002', 'GOOD', 'AVAILABLE'),
(3, 2, 'Sony VPL-FHZ85 Projector', 'Presentation', 'UIU-EQ-0003', 'EXCELLENT', 'AVAILABLE'),
(4, 2, 'Lenovo ThinkStation P3', 'Computing', 'UIU-EQ-0004', 'EXCELLENT', 'AVAILABLE'),
(5, 3, 'HP ProDesk 400 G9 Lab PC', 'Computing', 'UIU-EQ-0005', 'GOOD', 'AVAILABLE'),
(6, 3, 'HP ProDesk 400 G9 Lab PC', 'Computing', 'UIU-EQ-0006', 'GOOD', 'AVAILABLE'),
(7, 4, 'Logitech Rally Bar Video Kit', 'AV Conferencing', 'UIU-EQ-0007', 'EXCELLENT', 'AVAILABLE'),
(8, 4, 'Epson EB-L520U Projector', 'Presentation', 'UIU-EQ-0008', 'GOOD', 'AVAILABLE'),
(9, 6, 'Fluke 190-504 ScopeMeter', 'Test & Measurement', 'UIU-EQ-0009', 'GOOD', 'AVAILABLE'),
(10, 7, 'Keysight DSOX1204G Oscilloscope', 'Test & Measurement', 'UIU-EQ-0010', 'FAIR', 'AVAILABLE'),
(11, 6, 'Schneider Electric Training Panel', 'Electrical Training', 'UIU-EQ-0011', 'GOOD', 'AVAILABLE'),
(12, 27, 'Canon EOS R6 Camera Kit', 'Media Production', 'UIU-EQ-0012', 'GOOD', 'UNDER_MAINTENANCE'),
(13, 27, 'Rode Wireless GO II Mic Set', 'Media Production', 'UIU-EQ-0013', 'EXCELLENT', 'AVAILABLE'),
(14, 27, 'Manfrotto 504X Tripod', 'Media Production', 'UIU-EQ-0014', 'GOOD', 'AVAILABLE'),
(15, 28, 'Dell Precision 3680 Editing PC', 'Computing', 'UIU-EQ-0015', 'EXCELLENT', 'AVAILABLE'),
(16, 24, 'HTC Vive Focus 3 Headset', 'AR/VR', 'UIU-EQ-0016', 'GOOD', 'AVAILABLE'),
(17, 25, 'MakerBot Method X 3D Printer', 'Fabrication', 'UIU-EQ-0017', 'GOOD', 'AVAILABLE'),
(18, 21, 'Leica FlexLine TS07 Total Station', 'Surveying', 'UIU-EQ-0018', 'EXCELLENT', 'AVAILABLE'),
(19, 18, 'Thermo Scientific Precision Water Bath', 'Lab Equipment', 'UIU-EQ-0019', 'GOOD', 'AVAILABLE'),
(20, 18, 'Binder BD 56 Incubator', 'Lab Equipment', 'UIU-EQ-0020', 'GOOD', 'AVAILABLE'),
(21, 29, 'Laerdal Resusci Anne Manikin', 'Health Skills', 'UIU-EQ-0021', 'GOOD', 'AVAILABLE'),
(22, 30, 'Bloomberg Terminal Workstation', 'Finance', 'UIU-EQ-0022', 'EXCELLENT', 'AVAILABLE'),
(23, 27, 'Focusrite Scarlett 4i4 Audio Interface', 'Media Production', 'UIU-EQ-0023', 'GOOD', 'AVAILABLE'),
(24, 7, 'APC Smart-UPS SRT 3000VA', 'Power', 'UIU-EQ-0024', 'GOOD', 'AVAILABLE'),
(25, NULL, 'Epson EB-FH52 Portable Projector', 'Presentation', 'UIU-EQ-0025', 'GOOD', 'ASSIGNED'),
(26, NULL, 'Bose F1 Model 812 PA Speaker', 'Audio', 'UIU-EQ-0026', 'EXCELLENT', 'ASSIGNED'),
(27, NULL, 'Logitech MeetUp Conference Camera', 'AV Conferencing', 'UIU-EQ-0027', 'GOOD', 'ASSIGNED'),
(28, NULL, 'Owl Labs Meeting Owl 3', 'AV Conferencing', 'UIU-EQ-0028', 'EXCELLENT', 'ASSIGNED'),
(29, NULL, 'Hiseeu 360 Document Camera', 'Presentation', 'UIU-EQ-0029', 'FAIR', 'ASSIGNED'),
(30, NULL, 'Bosch GLL 3-80 Line Laser', 'Surveying', 'UIU-EQ-0030', 'GOOD', 'AVAILABLE');

-- 50 bookings across the last five months and the next week ------------------
-- 32 CONFIRMED, 8 PENDING, 5 COMPLETED, 3 REJECTED, 2 CANCELLED
INSERT INTO bookings (booking_id, user_id, room_id, booking_date, start_time, end_time, purpose, booking_status, approved_by) VALUES
(1, 2, 1, CURRENT_DATE - 150, TIME '09:00', TIME '10:30', 'Algorithms tutorial - Section A', 'COMPLETED', 3),
(2, 1, 1, CURRENT_DATE - 143, TIME '11:00', TIME '12:30', 'Data structures study circle', 'COMPLETED', 21),
(3, 5, 3, CURRENT_DATE - 138, TIME '14:00', TIME '16:00', 'Python lab practice session', 'COMPLETED', 22),
(4, 12, 8, CURRENT_DATE - 132, TIME '10:00', TIME '11:30', 'Academic writing workshop', 'COMPLETED', 3),
(5, 6, 6, CURRENT_DATE - 124, TIME '13:00', TIME '15:00', 'Circuit analysis make-up lab', 'COMPLETED', 3),
(6, 1, 2, CURRENT_DATE - 118, TIME '09:30', TIME '11:00', 'CSE project pitch rehearsal', 'CONFIRMED', 21),
(7, 8, 17, CURRENT_DATE - 113, TIME '11:00', TIME '12:30', 'Development economics seminar', 'CONFIRMED', 25),
(8, 13, 4, CURRENT_DATE - 108, TIME '15:00', TIME '16:30', 'Competitive programming mock', 'CANCELLED', NULL),
(9, 15, 20, CURRENT_DATE - 102, TIME '10:00', TIME '12:00', 'Fluid mechanics consultation', 'CONFIRMED', 22),
(10, 3, 16, CURRENT_DATE - 94, TIME '14:00', TIME '16:00', 'Registrar case review workshop', 'CONFIRMED', 3),
(11, 10, 18, CURRENT_DATE - 89, TIME '09:00', TIME '11:00', 'Pharmacognosy practical - Group B', 'CONFIRMED', 21),
(12, 18, 26, CURRENT_DATE - 84, TIME '10:30', TIME '12:00', 'Mock hearing - appellate round', 'CONFIRMED', 25),
(13, 14, 24, CURRENT_DATE - 80, TIME '13:00', TIME '17:00', 'Studio critique - Housing studio', 'CONFIRMED', 22),
(14, 7, 15, CURRENT_DATE - 76, TIME '11:00', TIME '12:30', 'Marketing analytics case prep', 'REJECTED', 3),
(15, 19, 30, CURRENT_DATE - 72, TIME '14:00', TIME '15:30', 'Portfolio risk modelling lab', 'CONFIRMED', 21),
(16, 16, 10, CURRENT_DATE - 66, TIME '10:00', TIME '12:00', 'Documentary research session', 'CONFIRMED', 3),
(17, 2, 1, CURRENT_DATE - 62, TIME '09:00', TIME '10:30', 'Database systems tutorial', 'CONFIRMED', 22),
(18, 9, 3, CURRENT_DATE - 57, TIME '16:00', TIME '18:00', 'Hackathon team work session', 'CONFIRMED', 21),
(19, 20, 29, CURRENT_DATE - 53, TIME '09:30', TIME '11:30', 'Community health demonstration', 'CONFIRMED', 25),
(20, 5, 2, CURRENT_DATE - 48, TIME '13:00', TIME '14:30', 'Software engineering stand-up', 'CONFIRMED', 22),
(21, 26, 5, CURRENT_DATE - 45, TIME '10:00', TIME '11:30', 'Drama society script reading', 'REJECTED', 3),
(22, 28, 9, CURRENT_DATE - 42, TIME '14:00', TIME '16:00', 'Applied mathematics problem clinic', 'CONFIRMED', 21),
(23, 12, 8, CURRENT_DATE - 36, TIME '10:00', TIME '11:30', 'Research writing consultation', 'CONFIRMED', 25),
(24, 1, 4, CURRENT_DATE - 31, TIME '15:00', TIME '16:30', 'DBMS project team review', 'CONFIRMED', 22),
(25, 27, 20, CURRENT_DATE - 28, TIME '09:00', TIME '11:00', 'Surveying field data workshop', 'CONFIRMED', 3),
(26, 8, 17, CURRENT_DATE - 24, TIME '11:00', TIME '12:30', 'Econometrics revision session', 'CONFIRMED', 25),
(27, 21, 12, CURRENT_DATE - 21, TIME '10:00', TIME '13:00', 'Industry connect orientation', 'CONFIRMED', 3),
(28, 16, 13, CURRENT_DATE - 18, TIME '16:00', TIME '18:00', 'Inter-department futsal practice', 'CANCELLED', NULL),
(29, 2, 3, CURRENT_DATE - 14, TIME '13:00', TIME '15:00', 'Data mining lab - Section B', 'CONFIRMED', 21),
(30, 10, 19, CURRENT_DATE - 11, TIME '09:00', TIME '11:00', 'Dispensing practice - Group A', 'CONFIRMED', 22),
(31, 2, 1, CURRENT_DATE - 7, TIME '09:00', TIME '10:30', 'Final year project clinic', 'CONFIRMED', 22),
(32, 1, 2, CURRENT_DATE - 4, TIME '11:00', TIME '12:30', 'CSE 4100 project review', 'CONFIRMED', 21),
(33, 5, 3, CURRENT_DATE - 2, TIME '14:00', TIME '16:00', 'Competitive programming practice', 'CONFIRMED', 22),
(34, 1, 1, CURRENT_DATE, TIME '09:00', TIME '10:30', 'DBMS mini project consultation', 'CONFIRMED', 3),
(35, 6, 6, CURRENT_DATE, TIME '11:00', TIME '12:30', 'Signals and systems problem session', 'CONFIRMED', 21),
(36, 7, 15, CURRENT_DATE, TIME '14:00', TIME '15:30', 'Business analytics group meeting', 'CONFIRMED', 25),
(37, 9, 4, CURRENT_DATE + 1, TIME '10:00', TIME '11:30', 'Thesis literature review group', 'PENDING', NULL),
(38, 13, 2, CURRENT_DATE + 2, TIME '13:00', TIME '15:00', 'Mock contest - phase one', 'PENDING', NULL),
(39, 26, 5, CURRENT_DATE + 3, TIME '09:30', TIME '11:00', 'Peer review writing circle', 'PENDING', NULL),
(40, 14, 24, CURRENT_DATE + 4, TIME '10:00', TIME '13:00', 'Model making open studio', 'PENDING', NULL),
(41, 19, 30, CURRENT_DATE + 1, TIME '09:00', TIME '10:30', 'Bloomberg terminal training', 'PENDING', NULL),
(42, 10, 18, CURRENT_DATE + 2, TIME '14:00', TIME '16:00', 'Pharmacology practical briefing', 'PENDING', NULL),
(43, 18, 26, CURRENT_DATE + 3, TIME '14:00', TIME '15:30', 'Client counselling simulation', 'PENDING', NULL),
(44, 8, 17, CURRENT_DATE + 5, TIME '11:00', TIME '12:30', 'Public finance discussion', 'PENDING', NULL),
(45, 7, 16, CURRENT_DATE + 2, TIME '14:00', TIME '15:30', 'Case competition dry run', 'REJECTED', 3),
(46, 9, 3, CURRENT_DATE + 1, TIME '09:00', TIME '11:00', 'Hackathon mentoring session', 'CONFIRMED', 21),
(47, 15, 20, CURRENT_DATE + 2, TIME '10:00', TIME '12:00', 'CAD revision clinic', 'CONFIRMED', 25),
(48, 2, 4, CURRENT_DATE + 3, TIME '15:00', TIME '16:30', 'Project evaluation committee', 'CONFIRMED', 22),
(49, 12, 8, CURRENT_DATE + 4, TIME '10:00', TIME '11:30', 'Thesis writing bootcamp', 'CONFIRMED', 3),
(50, 10, 18, CURRENT_DATE + 5, TIME '09:00', TIME '11:00', 'Pharmacy practice - Group C', 'CONFIRMED', 21);

-- 40 equipment allocations: 5 active (returned_at IS NULL) and 35 returned ---
INSERT INTO booking_equipment (booking_equipment_id, booking_id, equipment_id, assigned_at, returned_at) VALUES
(1, 1, 1, (CURRENT_DATE - 151) + TIME '08:45', (CURRENT_DATE - 150) + TIME '10:45'),
(2, 1, 2, (CURRENT_DATE - 151) + TIME '08:45', (CURRENT_DATE - 150) + TIME '10:45'),
(3, 2, 3, (CURRENT_DATE - 144) + TIME '10:45', (CURRENT_DATE - 143) + TIME '12:45'),
(4, 2, 4, (CURRENT_DATE - 144) + TIME '10:45', (CURRENT_DATE - 143) + TIME '12:45'),
(5, 3, 5, (CURRENT_DATE - 139) + TIME '13:45', (CURRENT_DATE - 138) + TIME '16:15'),
(6, 3, 6, (CURRENT_DATE - 139) + TIME '13:45', (CURRENT_DATE - 138) + TIME '16:15'),
(7, 3, 8, (CURRENT_DATE - 139) + TIME '13:45', (CURRENT_DATE - 138) + TIME '16:15'),
(8, 4, 7, (CURRENT_DATE - 133) + TIME '09:45', (CURRENT_DATE - 132) + TIME '11:45'),
(9, 4, 8, (CURRENT_DATE - 133) + TIME '09:45', (CURRENT_DATE - 132) + TIME '11:45'),
(10, 5, 9, (CURRENT_DATE - 125) + TIME '12:45', (CURRENT_DATE - 124) + TIME '15:15'),
(11, 5, 11, (CURRENT_DATE - 125) + TIME '12:45', (CURRENT_DATE - 124) + TIME '15:15'),
(12, 6, 3, (CURRENT_DATE - 119) + TIME '09:15', (CURRENT_DATE - 118) + TIME '11:15'),
(13, 6, 25, (CURRENT_DATE - 119) + TIME '09:15', (CURRENT_DATE - 118) + TIME '11:15'),
(14, 7, 3, (CURRENT_DATE - 114) + TIME '10:45', (CURRENT_DATE - 113) + TIME '12:45'),
(15, 7, 30, (CURRENT_DATE - 114) + TIME '10:45', (CURRENT_DATE - 113) + TIME '12:45'),
(16, 9, 25, (CURRENT_DATE - 103) + TIME '09:45', (CURRENT_DATE - 102) + TIME '12:15'),
(17, 9, 30, (CURRENT_DATE - 103) + TIME '09:45', (CURRENT_DATE - 102) + TIME '12:15'),
(18, 10, 7, (CURRENT_DATE - 95) + TIME '13:45', (CURRENT_DATE - 94) + TIME '16:15'),
(19, 10, 8, (CURRENT_DATE - 95) + TIME '13:45', (CURRENT_DATE - 94) + TIME '16:15'),
(20, 11, 19, (CURRENT_DATE - 90) + TIME '08:45', (CURRENT_DATE - 89) + TIME '11:15'),
(21, 11, 20, (CURRENT_DATE - 90) + TIME '08:45', (CURRENT_DATE - 89) + TIME '11:15'),
(22, 12, 29, (CURRENT_DATE - 85) + TIME '10:15', (CURRENT_DATE - 84) + TIME '12:15'),
(23, 12, 30, (CURRENT_DATE - 85) + TIME '10:15', (CURRENT_DATE - 84) + TIME '12:15'),
(24, 13, 16, (CURRENT_DATE - 81) + TIME '12:45', (CURRENT_DATE - 80) + TIME '17:15'),
(25, 13, 17, (CURRENT_DATE - 81) + TIME '12:45', (CURRENT_DATE - 80) + TIME '17:15'),
(26, 13, 26, (CURRENT_DATE - 81) + TIME '12:45', (CURRENT_DATE - 80) + TIME '17:15'),
(27, 15, 22, (CURRENT_DATE - 73) + TIME '13:45', (CURRENT_DATE - 72) + TIME '15:45'),
(28, 15, 29, (CURRENT_DATE - 73) + TIME '13:45', (CURRENT_DATE - 72) + TIME '15:45'),
(29, 16, 3, (CURRENT_DATE - 67) + TIME '09:45', (CURRENT_DATE - 66) + TIME '12:15'),
(30, 16, 30, (CURRENT_DATE - 67) + TIME '09:45', (CURRENT_DATE - 66) + TIME '12:15'),
(31, 17, 1, (CURRENT_DATE - 63) + TIME '08:45', (CURRENT_DATE - 62) + TIME '10:45'),
(32, 17, 8, (CURRENT_DATE - 63) + TIME '08:45', (CURRENT_DATE - 62) + TIME '10:45'),
(33, 18, 5, (CURRENT_DATE - 58) + TIME '15:45', (CURRENT_DATE - 57) + TIME '18:15'),
(34, 18, 6, (CURRENT_DATE - 58) + TIME '15:45', (CURRENT_DATE - 57) + TIME '18:15'),
(35, 20, 25, (CURRENT_DATE - 49) + TIME '12:45', (CURRENT_DATE - 48) + TIME '14:45'),
(36, 34, 25, now(), NULL),
(37, 36, 26, now(), NULL),
(38, 46, 27, now(), NULL),
(39, 47, 28, now(), NULL),
(40, 49, 29, now(), NULL);

-- 20 maintenance requests ----------------------------------------------------
-- OPEN 6, ASSIGNED 5, IN_PROGRESS 4, RESOLVED 3, CLOSED 2
INSERT INTO maintenance_requests (request_id, submitted_by, room_id, equipment_id, issue_title, issue_description, priority, request_status, created_at) VALUES
(1, 5, 22, NULL, 'Exhaust fan not extracting heat', 'The exhaust fan above the heat engine bench runs but does not extract air. The belt appears loose and the guard is rattling.', 'HIGH', 'OPEN', now() - INTERVAL '1 day'),
(2, 6, 23, NULL, 'Test cell door seal damaged', 'The rubber seal around the test cell door has torn. Heat escapes during runs and the door does not latch tightly.', 'HIGH', 'ASSIGNED', now() - INTERVAL '2 days'),
(3, 16, 27, 12, 'Studio camera kit will not power on', 'The Canon EOS R6 body does not power on with either battery. The contact pins look worn.', 'HIGH', 'ASSIGNED', now() - INTERVAL '5 days'),
(4, 14, 28, NULL, 'Editing suite network port is dead', 'The left-hand network port in Editing Suite 2 does not link. Students cannot reach the shared project drive.', 'MEDIUM', 'ASSIGNED', now() - INTERVAL '6 days'),
(5, 7, 15, NULL, 'Projector image flickers during lectures', 'The ceiling projector flickers for a few seconds after warm-up. The lamp indicator is amber.', 'MEDIUM', 'IN_PROGRESS', now() - INTERVAL '7 days'),
(6, 10, 19, NULL, 'Dispensing sink drains slowly', 'The sink at the compounding bench drains very slowly and backs up when two taps run together.', 'MEDIUM', 'IN_PROGRESS', now() - INTERVAL '8 days'),
(7, 9, 4, 7, 'Conference camera drops from meetings', 'The Logitech Rally Bar disconnects from Teams calls after ten to fifteen minutes. A firmware reset did not fix it.', 'MEDIUM', 'IN_PROGRESS', now() - INTERVAL '9 days'),
(8, 12, 8, NULL, 'Two chairs have broken casters', 'Two chairs in the third row have cracked bases. They tilt badly and are unsafe to use.', 'LOW', 'RESOLVED', now() - INTERVAL '18 days'),
(9, 20, 29, 21, 'Training manikin air leak', 'The Resusci Anne manikin does not hold chest rise during ventilation practice. There is a visible leak at the neck seal.', 'MEDIUM', 'RESOLVED', now() - INTERVAL '20 days'),
(10, 13, 3, NULL, 'Workstation 14 reboots randomly', 'PC 14, the second from the window, reboots during long compile jobs. The event log shows a thermal warning.', 'HIGH', 'CLOSED', now() - INTERVAL '32 days'),
(11, 2, 1, NULL, 'Whiteboard mounting is loose', 'The right side of the whiteboard pulls away from the wall when erased. The wall anchors need replacing.', 'LOW', 'ASSIGNED', now() - INTERVAL '3 days'),
(12, 10, 18, 20, 'Incubator temperature drifts above set point', 'The incubator holds 37 degrees for an hour, then drifts to 39 degrees. The door gasket may need replacement.', 'HIGH', 'ASSIGNED', now() - INTERVAL '2 days'),
(13, 18, 26, NULL, 'Lectern microphone has no output', 'The gooseneck microphone on the lectern produces no sound through the room speakers. A spare cable was tested.', 'MEDIUM', 'IN_PROGRESS', now() - INTERVAL '4 days'),
(14, 1, 2, NULL, 'Window blind cord snapped', 'The blind cord on the east window snapped during the morning class. The blind is stuck halfway down.', 'LOW', 'OPEN', now() - INTERVAL '1 day'),
(15, 19, 30, NULL, 'One monitor does not wake from sleep', 'The left monitor at seat 18 stays black after sleep. It works after a full restart of the workstation.', 'LOW', 'OPEN', now() - INTERVAL '2 days'),
(16, 5, 13, NULL, 'Court floodlight flickering', 'The second floodlight from the entrance flickers on and off. It is distracting during evening practice.', 'MEDIUM', 'OPEN', now() - INTERVAL '1 day'),
(17, 3, 12, NULL, 'Stage left step handrail loose', 'The handrail on the stage-left steps moves when held. The mounting bolts need tightening before the next event.', 'HIGH', 'OPEN', now() - INTERVAL '2 days'),
(18, 6, 6, 10, 'Oscilloscope channel 2 reads zero', 'Channel 2 of the Keysight oscilloscope shows a flat trace on all ranges. Channel 1 and the probes are fine.', 'MEDIUM', 'RESOLVED', now() - INTERVAL '16 days'),
(19, 8, 17, NULL, 'Air conditioner leaks onto floor', 'The front-left air conditioner drips water onto the carpet near the aisle. A bucket is catching it for now.', 'HIGH', 'CLOSED', now() - INTERVAL '27 days'),
(20, 26, 5, NULL, 'Broken desk bracket in row two', 'The desk bracket at seat 12 has come away from the frame. The desk surface tips forward when used.', 'MEDIUM', 'OPEN', now() - INTERVAL '3 days');

-- 30 maintenance updates (the timeline behind each progressed request) -------
INSERT INTO maintenance_updates (update_id, request_id, updated_by, previous_status, new_status, update_note, updated_at) VALUES
(1, 2, 3, 'OPEN', 'ASSIGNED', 'Assigned to Md. Rashed Karim to inspect the door seal and latch.', now() - INTERVAL '2 days' + INTERVAL '5 hours'),
(2, 3, 3, 'OPEN', 'ASSIGNED', 'Assigned to Md. Rashed Karim for camera diagnostics.', now() - INTERVAL '5 days' + INTERVAL '5 hours'),
(3, 4, 21, 'OPEN', 'ASSIGNED', 'Assigned to Rafiqul Islam for network port testing.', now() - INTERVAL '6 days' + INTERVAL '5 hours'),
(4, 5, 3, 'OPEN', 'ASSIGNED', 'Assigned to Akter Hossain for projector inspection.', now() - INTERVAL '7 days' + INTERVAL '5 hours'),
(5, 5, 23, 'ASSIGNED', 'IN_PROGRESS', 'Warm-up test confirmed intermittent flicker. Lamp module ordered.', now() - INTERVAL '6 days'),
(6, 6, 21, 'OPEN', 'ASSIGNED', 'Assigned to Md. Rashed Karim for drain inspection.', now() - INTERVAL '8 days' + INTERVAL '5 hours'),
(7, 6, 4, 'ASSIGNED', 'IN_PROGRESS', 'Drain trap opened and cleared. Testing flow before closing.', now() - INTERVAL '7 days'),
(8, 7, 3, 'OPEN', 'ASSIGNED', 'Assigned to Rafiqul Islam for AV fault diagnosis.', now() - INTERVAL '9 days' + INTERVAL '5 hours'),
(9, 7, 11, 'ASSIGNED', 'IN_PROGRESS', 'Rolled back firmware and monitoring a 30-minute call.', now() - INTERVAL '8 days'),
(10, 8, 22, 'OPEN', 'ASSIGNED', 'Assigned to Mohammad Ali for furniture repair.', now() - INTERVAL '18 days' + INTERVAL '5 hours'),
(11, 8, 17, 'ASSIGNED', 'IN_PROGRESS', 'Replacement casters fitted to both chairs.', now() - INTERVAL '17 days'),
(12, 8, 17, 'IN_PROGRESS', 'RESOLVED', 'Chairs returned to service. Old bases sent for disposal.', now() - INTERVAL '15 days'),
(13, 9, 3, 'OPEN', 'ASSIGNED', 'Assigned to Rafiqul Islam for manikin inspection.', now() - INTERVAL '20 days' + INTERVAL '5 hours'),
(14, 9, 11, 'ASSIGNED', 'IN_PROGRESS', 'Neck seal replaced and leak tested.', now() - INTERVAL '19 days'),
(15, 9, 11, 'IN_PROGRESS', 'RESOLVED', 'Chest rise now holds for 30 seconds. Manikin returned to the lab.', now() - INTERVAL '17 days'),
(16, 10, 21, 'OPEN', 'ASSIGNED', 'Assigned to Akter Hossain for workstation diagnostics.', now() - INTERVAL '32 days' + INTERVAL '5 hours'),
(17, 10, 23, 'ASSIGNED', 'IN_PROGRESS', 'Opened chassis and cleaned dust from heatsink and fan.', now() - INTERVAL '31 days'),
(18, 10, 23, 'IN_PROGRESS', 'RESOLVED', 'Thermal paste replaced. Stress test ran for two hours without a reboot.', now() - INTERVAL '29 days'),
(19, 10, 3, 'RESOLVED', 'CLOSED', 'Lab coordinator confirmed the workstation is stable. Ticket closed.', now() - INTERVAL '28 days'),
(20, 11, 22, 'OPEN', 'ASSIGNED', 'Assigned to Mohammad Ali to refit wall anchors.', now() - INTERVAL '3 days' + INTERVAL '5 hours'),
(21, 12, 3, 'OPEN', 'ASSIGNED', 'Assigned to Md. Rashed Karim for gasket and thermostat check.', now() - INTERVAL '2 days' + INTERVAL '5 hours'),
(22, 13, 21, 'OPEN', 'ASSIGNED', 'Assigned to Rafiqul Islam for audio fault diagnosis.', now() - INTERVAL '4 days' + INTERVAL '5 hours'),
(23, 13, 11, 'ASSIGNED', 'IN_PROGRESS', 'Lectern cable replaced. Microphone still silent; checking mixer input.', now() - INTERVAL '3 days'),
(24, 18, 22, 'OPEN', 'ASSIGNED', 'Assigned to Rafiqul Islam for bench diagnostics.', now() - INTERVAL '16 days' + INTERVAL '5 hours'),
(25, 18, 11, 'ASSIGNED', 'IN_PROGRESS', 'Probe compensation checked. Channel 2 input module is faulty.', now() - INTERVAL '15 days'),
(26, 18, 11, 'IN_PROGRESS', 'RESOLVED', 'Input module replaced and calibration verified on both channels.', now() - INTERVAL '13 days'),
(27, 19, 3, 'OPEN', 'ASSIGNED', 'Assigned to Akter Hossain for AC inspection.', now() - INTERVAL '27 days' + INTERVAL '5 hours'),
(28, 19, 23, 'ASSIGNED', 'IN_PROGRESS', 'Drain line cleared and insulation replaced.', now() - INTERVAL '26 days'),
(29, 19, 23, 'IN_PROGRESS', 'RESOLVED', 'Leak test passed. Carpet dried and AC unit returned to service.', now() - INTERVAL '24 days'),
(30, 19, 21, 'RESOLVED', 'CLOSED', 'Facilities supervisor signed off after two dry days.', now() - INTERVAL '23 days');

-- 20 staff assignments: 14 request assignments + 6 standing facility duties ---
INSERT INTO staff_assignments (assignment_id, staff_user_id, facility_id, request_id, assigned_role, assigned_at, assignment_status) VALUES
(1, 4, 9, 2, 'Mechanical Technician', now() - INTERVAL '2 days' + INTERVAL '5 hours', 'ACTIVE'),
(2, 4, 12, 3, 'AV Equipment Technician', now() - INTERVAL '5 days' + INTERVAL '5 hours', 'ACTIVE'),
(3, 11, 12, 4, 'Network Technician', now() - INTERVAL '6 days' + INTERVAL '5 hours', 'ACTIVE'),
(4, 23, 6, 5, 'AV Technician', now() - INTERVAL '7 days' + INTERVAL '5 hours', 'ACTIVE'),
(5, 4, 7, 6, 'Plumber', now() - INTERVAL '8 days' + INTERVAL '5 hours', 'ACTIVE'),
(6, 11, 1, 7, 'AV Conferencing Technician', now() - INTERVAL '9 days' + INTERVAL '5 hours', 'ACTIVE'),
(7, 17, 2, 8, 'Furniture Technician', now() - INTERVAL '18 days' + INTERVAL '5 hours', 'COMPLETED'),
(8, 11, 13, 9, 'Health Skills Lab Technician', now() - INTERVAL '20 days' + INTERVAL '5 hours', 'COMPLETED'),
(9, 23, 1, 10, 'IT Support Technician', now() - INTERVAL '32 days' + INTERVAL '5 hours', 'COMPLETED'),
(10, 17, 1, 11, 'Carpenter', now() - INTERVAL '3 days' + INTERVAL '5 hours', 'ACTIVE'),
(11, 4, 7, 12, 'Lab Equipment Technician', now() - INTERVAL '2 days' + INTERVAL '5 hours', 'ACTIVE'),
(12, 11, 11, 13, 'Audio Technician', now() - INTERVAL '4 days' + INTERVAL '5 hours', 'ACTIVE'),
(13, 11, 2, 18, 'Electronics Technician', now() - INTERVAL '16 days' + INTERVAL '5 hours', 'COMPLETED'),
(14, 23, 6, 19, 'HVAC Technician', now() - INTERVAL '27 days' + INTERVAL '5 hours', 'COMPLETED'),
(15, 4, 9, NULL, 'Mechanical Laboratory Caretaker', now() - INTERVAL '120 days', 'ACTIVE'),
(16, 4, 7, NULL, 'Pharmacy Lab Support', now() - INTERVAL '110 days', 'ACTIVE'),
(17, 11, 1, NULL, 'CSE Building Electrician', now() - INTERVAL '115 days', 'ACTIVE'),
(18, 11, 2, NULL, 'EEE Building Electrician', now() - INTERVAL '105 days', 'ACTIVE'),
(19, 17, 6, NULL, 'BBA Building Handyman', now() - INTERVAL '100 days', 'ACTIVE'),
(20, 23, 8, NULL, 'Civil Lab Attendant', now() - INTERVAL '95 days', 'ACTIVE');

-- 230 historical activity log records ---------------------------------------
-- The booking and maintenance triggers add new records when the app is used.
INSERT INTO activity_logs (user_id, action_type, table_name, record_id, action_description, action_timestamp)
SELECT
  1 + (s.n % 30),
  CASE s.n % 8
    WHEN 0 THEN 'BOOKING_APPROVED'
    WHEN 1 THEN 'BOOKING_CREATED'
    WHEN 2 THEN 'MAINTENANCE_STATUS_CHANGED'
    WHEN 3 THEN 'EQUIPMENT_ASSIGNED'
    WHEN 4 THEN 'EQUIPMENT_RETURNED'
    WHEN 5 THEN 'MAINTENANCE_REPORTED'
    WHEN 6 THEN 'USER_STATUS_CHECKED'
    ELSE 'FACILITY_STATUS_CHECKED'
  END,
  CASE s.n % 8
    WHEN 0 THEN 'bookings'
    WHEN 1 THEN 'bookings'
    WHEN 2 THEN 'maintenance_requests'
    WHEN 3 THEN 'booking_equipment'
    WHEN 4 THEN 'booking_equipment'
    WHEN 5 THEN 'maintenance_requests'
    WHEN 6 THEN 'app_users'
    ELSE 'facilities'
  END,
  CASE s.n % 8
    WHEN 0 THEN 1 + (s.n % 50)
    WHEN 1 THEN 1 + (s.n % 50)
    WHEN 2 THEN 1 + (s.n % 20)
    WHEN 3 THEN 1 + (s.n % 40)
    WHEN 4 THEN 1 + (s.n % 40)
    WHEN 5 THEN 1 + (s.n % 20)
    WHEN 6 THEN 1 + (s.n % 30)
    ELSE 1 + (s.n % 15)
  END,
  CASE s.n % 8
    WHEN 0 THEN CONCAT('Booking #', 1 + (s.n % 50), ' approved after schedule review.')
    WHEN 1 THEN CONCAT('Booking #', 1 + (s.n % 50), ' submitted for staff review.')
    WHEN 2 THEN CONCAT('Maintenance request #', 1 + (s.n % 20), ' status updated after technician review.')
    WHEN 3 THEN CONCAT('Equipment allocation #', 1 + (s.n % 40), ' recorded for an approved booking.')
    WHEN 4 THEN CONCAT('Equipment allocation #', 1 + (s.n % 40), ' marked as returned to central store.')
    WHEN 5 THEN CONCAT('Maintenance request #', 1 + (s.n % 20), ' logged by a campus user.')
    WHEN 6 THEN CONCAT('Account #', 1 + (s.n % 30), ' status checked by administration.')
    ELSE CONCAT('Facility #', 1 + (s.n % 15), ' routine status check completed.')
  END,
  now() - (s.n * INTERVAL '9 hours')
FROM generate_series(1, 230) AS s(n);

-- Move identity sequences past the explicit seed IDs -------------------------
SELECT setval(pg_get_serial_sequence('campusflow.departments', 'department_id'), (SELECT max(department_id) FROM departments));
SELECT setval(pg_get_serial_sequence('campusflow.app_users', 'user_id'), (SELECT max(user_id) FROM app_users));
SELECT setval(pg_get_serial_sequence('campusflow.facilities', 'facility_id'), (SELECT max(facility_id) FROM facilities));
SELECT setval(pg_get_serial_sequence('campusflow.rooms', 'room_id'), (SELECT max(room_id) FROM rooms));
SELECT setval(pg_get_serial_sequence('campusflow.equipment', 'equipment_id'), (SELECT max(equipment_id) FROM equipment));
SELECT setval(pg_get_serial_sequence('campusflow.bookings', 'booking_id'), (SELECT max(booking_id) FROM bookings));
SELECT setval(pg_get_serial_sequence('campusflow.booking_equipment', 'booking_equipment_id'), (SELECT max(booking_equipment_id) FROM booking_equipment));
SELECT setval(pg_get_serial_sequence('campusflow.maintenance_requests', 'request_id'), (SELECT max(request_id) FROM maintenance_requests));
SELECT setval(pg_get_serial_sequence('campusflow.maintenance_updates', 'update_id'), (SELECT max(update_id) FROM maintenance_updates));
SELECT setval(pg_get_serial_sequence('campusflow.staff_assignments', 'assignment_id'), (SELECT max(assignment_id) FROM staff_assignments));
SELECT setval(pg_get_serial_sequence('campusflow.activity_logs', 'log_id'), (SELECT max(log_id) FROM activity_logs));
