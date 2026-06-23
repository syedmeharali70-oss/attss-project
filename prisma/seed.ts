import { PrismaClient, Role, FacultyType, RoomType, CourseType, EntryType, RoomTypeRequired, DayOfWeek, Shift, AvailabilityType, SessionStatus, ViolationSeverity } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const SALT_ROUNDS = 12;

// ── Helpers ──────────────────────────────────────────────────────────────

function hashPassword(password: string): string {
  return bcrypt.hashSync(password, SALT_ROUNDS);
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickRandomN<T>(arr: T[], n: number): T[] {
  const shuffled = [...arr].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, n);
}

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

// ── Data Definitions ─────────────────────────────────────────────────────

const DEPARTMENTS = [
  { name: 'Department of Computer Science', code: 'CS' },
  { name: 'Department of Software Engineering', code: 'SE' },
  { name: 'Department of Information Technology', code: 'IT' },
  { name: 'Department of Electrical Engineering', code: 'EE' },
  { name: 'Department of Mechanical Engineering', code: 'ME' },
  { name: 'Department of Civil Engineering', code: 'CE' },
  { name: 'Department of Mathematics', code: 'MATH' },
  { name: 'Department of Physics', code: 'PHY' },
  { name: 'Department of Business Administration', code: 'BBA' },
  { name: 'Department of Economics', code: 'ECO' },
];

const PROGRAMS_PER_DEPT = [
  ['BS Computer Science', 'MS Computer Science'],
  ['BS Software Engineering', 'MS Software Engineering'],
  ['BS Information Technology', 'MS Information Technology'],
  ['BS Electrical Engineering', 'MS Electrical Engineering'],
  ['BS Mechanical Engineering', 'MS Mechanical Engineering'],
  ['BS Civil Engineering', 'MS Civil Engineering'],
  ['BS Mathematics', 'MS Mathematics'],
  ['BS Physics', 'MS Physics'],
  ['BBA (Hons)', 'MBA'],
  ['BS Economics', 'MS Economics'],
];

const BUILDINGS = [
  { name: 'Main Academic Block', code: 'MAIN' },
  { name: 'Computer Science Block', code: 'CSBLK' },
  { name: 'Engineering Block', code: 'ENGBLK' },
  { name: 'Administration Block', code: 'ADMIN' },
];

const ROOMS = [
  { roomNumber: '101', buildingCode: 'MAIN', roomType: RoomType.lecture_hall, capacity: 120, equipment: ['Projector', 'Whiteboard'] },
  { roomNumber: '102', buildingCode: 'MAIN', roomType: RoomType.lecture_hall, capacity: 120, equipment: ['Projector', 'Whiteboard'] },
  { roomNumber: '103', buildingCode: 'MAIN', roomType: RoomType.seminar_room, capacity: 40, equipment: ['Projector', 'Whiteboard', 'Audio System'] },
  { roomNumber: '201', buildingCode: 'MAIN', roomType: RoomType.lab, capacity: 30, equipment: ['Computers', 'Projector', 'Whiteboard'] },
  { roomNumber: '202', buildingCode: 'MAIN', roomType: RoomType.lab, capacity: 30, equipment: ['Computers', 'Projector'] },
  { roomNumber: '301', buildingCode: 'MAIN', roomType: RoomType.auditorium, capacity: 300, equipment: ['Projector', 'Audio System', 'Microphone'] },
  { roomNumber: 'A1', buildingCode: 'CSBLK', roomType: RoomType.lecture_hall, capacity: 80, equipment: ['Projector', 'Whiteboard'] },
  { roomNumber: 'A2', buildingCode: 'CSBLK', roomType: RoomType.lecture_hall, capacity: 80, equipment: ['Projector', 'Whiteboard'] },
  { roomNumber: 'B1', buildingCode: 'CSBLK', roomType: RoomType.lab, capacity: 35, equipment: ['Computers', 'Projector', 'Whiteboard', 'Network Switch'] },
  { roomNumber: 'B2', buildingCode: 'CSBLK', roomType: RoomType.lab, capacity: 35, equipment: ['Computers', 'Projector', 'Whiteboard', 'Network Switch'] },
  { roomNumber: 'C1', buildingCode: 'CSBLK', roomType: RoomType.seminar_room, capacity: 25, equipment: ['Projector', 'Whiteboard', 'Audio System'] },
  { roomNumber: 'E1', buildingCode: 'ENGBLK', roomType: RoomType.lecture_hall, capacity: 100, equipment: ['Projector', 'Whiteboard'] },
  { roomNumber: 'E2', buildingCode: 'ENGBLK', roomType: RoomType.lab, capacity: 25, equipment: ['Projector', 'Whiteboard', 'Lab Equipment'] },
  { roomNumber: 'E3', buildingCode: 'ENGBLK', roomType: RoomType.seminar_room, capacity: 30, equipment: ['Projector', 'Whiteboard'] },
  { roomNumber: 'AD1', buildingCode: 'ADMIN', roomType: RoomType.lecture_hall, capacity: 60, equipment: ['Projector', 'Whiteboard', 'Audio System'] },
];

const COURSES: { name: string; code: string; deptCode: string; creditTheory: number; creditLab: number; courseType: CourseType; requiredEquipment: string | null }[] = [
  // CS Department
  { name: 'Programming Fundamentals', code: 'CS101', deptCode: 'CS', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Data Structures & Algorithms', code: 'CS201', deptCode: 'CS', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Operating Systems', code: 'CS301', deptCode: 'CS', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Database Systems', code: 'CS302', deptCode: 'CS', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Software Engineering', code: 'CS401', deptCode: 'CS', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Artificial Intelligence', code: 'CS402', deptCode: 'CS', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Computer Networks', code: 'CS403', deptCode: 'CS', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers,Network Switch' },
  { name: 'Web Development', code: 'CS404', deptCode: 'CS', creditTheory: 2, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Mobile Application Development', code: 'CS405', deptCode: 'CS', creditTheory: 2, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Cloud Computing', code: 'CS406', deptCode: 'CS', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  // SE Department
  { name: 'Introduction to Software Engineering', code: 'SE101', deptCode: 'SE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Object-Oriented Programming', code: 'SE201', deptCode: 'SE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Software Design & Architecture', code: 'SE301', deptCode: 'SE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Software Quality Assurance', code: 'SE302', deptCode: 'SE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Requirements Engineering', code: 'SE401', deptCode: 'SE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'DevOps & CI/CD', code: 'SE402', deptCode: 'SE', creditTheory: 2, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Human-Computer Interaction', code: 'SE403', deptCode: 'SE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Software Project Management', code: 'SE404', deptCode: 'SE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Design Patterns', code: 'SE405', deptCode: 'SE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Agile Methodologies', code: 'SE406', deptCode: 'SE', creditTheory: 2, creditLab: 0, courseType: CourseType.short_course, requiredEquipment: null },
  // IT Department
  { name: 'Information Systems Fundamentals', code: 'IT101', deptCode: 'IT', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Network Administration', code: 'IT201', deptCode: 'IT', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers,Network Switch' },
  { name: 'Cybersecurity Fundamentals', code: 'IT301', deptCode: 'IT', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'IT Infrastructure Management', code: 'IT302', deptCode: 'IT', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Data Analytics', code: 'IT401', deptCode: 'IT', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Internet of Things', code: 'IT402', deptCode: 'IT', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'IT Governance & Compliance', code: 'IT403', deptCode: 'IT', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Digital Transformation', code: 'IT404', deptCode: 'IT', creditTheory: 2, creditLab: 0, courseType: CourseType.short_course, requiredEquipment: null },
  { name: 'Blockchain Technology', code: 'IT405', deptCode: 'IT', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'IT Service Management', code: 'IT406', deptCode: 'IT', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  // EE Department
  { name: 'Circuit Analysis', code: 'EE101', deptCode: 'EE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Digital Logic Design', code: 'EE201', deptCode: 'EE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Signals & Systems', code: 'EE301', deptCode: 'EE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Power Electronics', code: 'EE302', deptCode: 'EE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Control Systems', code: 'EE401', deptCode: 'EE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Embedded Systems', code: 'EE402', deptCode: 'EE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'VLSI Design', code: 'EE403', deptCode: 'EE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Renewable Energy Systems', code: 'EE404', deptCode: 'EE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Communication Systems', code: 'EE405', deptCode: 'EE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Microprocessor Systems', code: 'EE406', deptCode: 'EE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  // ME Department
  { name: 'Engineering Mechanics', code: 'ME101', deptCode: 'ME', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Thermodynamics', code: 'ME201', deptCode: 'ME', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Fluid Mechanics', code: 'ME301', deptCode: 'ME', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Machine Design', code: 'ME302', deptCode: 'ME', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Heat Transfer', code: 'ME401', deptCode: 'ME', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Manufacturing Processes', code: 'ME402', deptCode: 'ME', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Robotics & Automation', code: 'ME403', deptCode: 'ME', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Automotive Engineering', code: 'ME404', deptCode: 'ME', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'CAD/CAM', code: 'ME405', deptCode: 'ME', creditTheory: 2, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Aerodynamics', code: 'ME406', deptCode: 'ME', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  // CE Department
  { name: 'Engineering Drawing', code: 'CE101', deptCode: 'CE', creditTheory: 2, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Structural Analysis', code: 'CE201', deptCode: 'CE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Concrete Technology', code: 'CE301', deptCode: 'CE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Geotechnical Engineering', code: 'CE302', deptCode: 'CE', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Transportation Engineering', code: 'CE401', deptCode: 'CE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Environmental Engineering', code: 'CE402', deptCode: 'CE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Hydrology & Water Resources', code: 'CE403', deptCode: 'CE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Construction Management', code: 'CE404', deptCode: 'CE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Surveying', code: 'CE405', deptCode: 'CE', creditTheory: 2, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Bridge Engineering', code: 'CE406', deptCode: 'CE', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  // MATH Department
  { name: 'Calculus I', code: 'MATH101', deptCode: 'MATH', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Linear Algebra', code: 'MATH201', deptCode: 'MATH', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Differential Equations', code: 'MATH301', deptCode: 'MATH', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Probability & Statistics', code: 'MATH302', deptCode: 'MATH', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Numerical Analysis', code: 'MATH401', deptCode: 'MATH', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Discrete Mathematics', code: 'MATH402', deptCode: 'MATH', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Real Analysis', code: 'MATH403', deptCode: 'MATH', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Complex Analysis', code: 'MATH404', deptCode: 'MATH', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Graph Theory', code: 'MATH405', deptCode: 'MATH', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Operations Research', code: 'MATH406', deptCode: 'MATH', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  // PHY Department
  { name: 'Mechanics', code: 'PHY101', deptCode: 'PHY', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Electromagnetism', code: 'PHY201', deptCode: 'PHY', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Quantum Mechanics', code: 'PHY301', deptCode: 'PHY', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Thermodynamics & Statistical Physics', code: 'PHY302', deptCode: 'PHY', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Optics', code: 'PHY401', deptCode: 'PHY', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Lab Equipment' },
  { name: 'Solid State Physics', code: 'PHY402', deptCode: 'PHY', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Nuclear Physics', code: 'PHY403', deptCode: 'PHY', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Astrophysics', code: 'PHY404', deptCode: 'PHY', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Computational Physics', code: 'PHY405', deptCode: 'PHY', creditTheory: 2, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Particle Physics', code: 'PHY406', deptCode: 'PHY', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  // BBA Department
  { name: 'Principles of Management', code: 'BBA101', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Financial Accounting', code: 'BBA201', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Marketing Management', code: 'BBA301', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Organizational Behavior', code: 'BBA302', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Business Finance', code: 'BBA401', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Strategic Management', code: 'BBA402', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Human Resource Management', code: 'BBA403', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Entrepreneurship', code: 'BBA404', deptCode: 'BBA', creditTheory: 2, creditLab: 0, courseType: CourseType.short_course, requiredEquipment: null },
  { name: 'Business Ethics', code: 'BBA405', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Supply Chain Management', code: 'BBA406', deptCode: 'BBA', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  // ECO Department
  { name: 'Microeconomics', code: 'ECO101', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Macroeconomics', code: 'ECO201', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Econometrics', code: 'ECO301', deptCode: 'ECO', creditTheory: 3, creditLab: 1, courseType: CourseType.hybrid, requiredEquipment: 'Computers' },
  { name: 'Development Economics', code: 'ECO302', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'International Trade', code: 'ECO401', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Monetary Economics', code: 'ECO402', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Public Finance', code: 'ECO403', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Labor Economics', code: 'ECO404', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Environmental Economics', code: 'ECO405', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
  { name: 'Game Theory', code: 'ECO406', deptCode: 'ECO', creditTheory: 3, creditLab: 0, courseType: CourseType.pure_theory, requiredEquipment: null },
];

const FACULTY_FIRST_NAMES = [
  'Ahmad', 'Ali', 'Bilal', 'Faisal', 'Hassan', 'Imran', 'Kamran', 'Kashif', 'Mohammad', 'Naveed',
  'Omar', 'Rizwan', 'Saad', 'Tariq', 'Usman', 'Waqar', 'Yasir', 'Zahid', 'Adeel', 'Asif',
  'Babar', 'Danish', 'Ehsan', 'Farhan', 'Ghulam', 'Hamid', 'Irfan', 'Javed', 'Khalid', 'Liaquat',
  'Majid', 'Nadeem', 'Qasim', 'Rashid', 'Shahid', 'Tahir', 'Umar', 'Waseem', 'Yousaf', 'Zubair',
  'Aisha', 'Fatima', 'Hina', 'Kiran', 'Maria', 'Nadia', 'Rabia', 'Sadia', 'Tahira', 'Zara',
];

const FACULTY_LAST_NAMES = [
  'Khan', 'Ahmed', 'Ali', 'Hussain', 'Raza', 'Iqbal', 'Malik', 'Butt', 'Sheikh', 'Qureshi',
  'Siddiqui', 'Javed', 'Akram', 'Aslam', 'Mehmood', 'Rehman', 'Anwar', 'Bashir', 'Chaudhry', 'Dar',
];

const DESIGNATIONS = [
  'Lecturer', 'Assistant Professor', 'Associate Professor', 'Professor',
];

const TIME_SLOTS = [
  { dayOfWeek: DayOfWeek.Monday, startTime: '08:30:00', endTime: '10:00:00', slotLabel: 'Slot 1', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Monday, startTime: '10:15:00', endTime: '11:45:00', slotLabel: 'Slot 2', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Monday, startTime: '12:00:00', endTime: '13:30:00', slotLabel: 'Slot 3', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Monday, startTime: '14:30:00', endTime: '16:00:00', slotLabel: 'Slot 4', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Tuesday, startTime: '08:30:00', endTime: '10:00:00', slotLabel: 'Slot 1', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Tuesday, startTime: '10:15:00', endTime: '11:45:00', slotLabel: 'Slot 2', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Tuesday, startTime: '12:00:00', endTime: '13:30:00', slotLabel: 'Slot 3', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Tuesday, startTime: '14:30:00', endTime: '16:00:00', slotLabel: 'Slot 4', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Wednesday, startTime: '08:30:00', endTime: '10:00:00', slotLabel: 'Slot 1', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Wednesday, startTime: '10:15:00', endTime: '11:45:00', slotLabel: 'Slot 2', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Wednesday, startTime: '12:00:00', endTime: '13:30:00', slotLabel: 'Slot 3', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Wednesday, startTime: '14:30:00', endTime: '16:00:00', slotLabel: 'Slot 4', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Thursday, startTime: '08:30:00', endTime: '10:00:00', slotLabel: 'Slot 1', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Thursday, startTime: '10:15:00', endTime: '11:45:00', slotLabel: 'Slot 2', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Thursday, startTime: '12:00:00', endTime: '13:30:00', slotLabel: 'Slot 3', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Thursday, startTime: '14:30:00', endTime: '16:00:00', slotLabel: 'Slot 4', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Friday, startTime: '08:30:00', endTime: '10:00:00', slotLabel: 'Slot 1', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Friday, startTime: '10:15:00', endTime: '11:45:00', slotLabel: 'Slot 2', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Friday, startTime: '12:00:00', endTime: '13:30:00', slotLabel: 'Slot 3', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Friday, startTime: '14:30:00', endTime: '16:00:00', slotLabel: 'Slot 4', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Saturday, startTime: '08:30:00', endTime: '10:00:00', slotLabel: 'Slot 1', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Saturday, startTime: '10:15:00', endTime: '11:45:00', slotLabel: 'Slot 2', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Saturday, startTime: '12:00:00', endTime: '13:30:00', slotLabel: 'Slot 3', durationMins: 90 },
  { dayOfWeek: DayOfWeek.Saturday, startTime: '14:30:00', endTime: '16:00:00', slotLabel: 'Slot 4', durationMins: 90 },
];

const COURSE_SESSION_RULES = [
  { courseType: CourseType.pure_theory, creditTheory: 3, creditLab: 0, entryType: EntryType.theory, sessionsPerWeek: 3, durationMins: 60, roomTypeRequired: RoomTypeRequired.lecture_hall, notes: 'Standard theory course' },
  { courseType: CourseType.pure_theory, creditTheory: 2, creditLab: 0, entryType: EntryType.theory, sessionsPerWeek: 2, durationMins: 60, roomTypeRequired: RoomTypeRequired.lecture_hall, notes: 'Short theory course' },
  { courseType: CourseType.hybrid, creditTheory: 3, creditLab: 1, entryType: EntryType.theory, sessionsPerWeek: 3, durationMins: 60, roomTypeRequired: RoomTypeRequired.lecture_hall, notes: 'Hybrid theory component' },
  { courseType: CourseType.hybrid, creditTheory: 3, creditLab: 1, entryType: EntryType.lab, sessionsPerWeek: 1, durationMins: 120, roomTypeRequired: RoomTypeRequired.lab, notes: 'Hybrid lab component' },
  { courseType: CourseType.hybrid, creditTheory: 2, creditLab: 1, entryType: EntryType.theory, sessionsPerWeek: 2, durationMins: 60, roomTypeRequired: RoomTypeRequired.lecture_hall, notes: 'Short hybrid theory' },
  { courseType: CourseType.hybrid, creditTheory: 2, creditLab: 1, entryType: EntryType.lab, sessionsPerWeek: 1, durationMins: 120, roomTypeRequired: RoomTypeRequired.lab, notes: 'Short hybrid lab' },
  { courseType: CourseType.pure_practical, creditTheory: 0, creditLab: 3, entryType: EntryType.lab, sessionsPerWeek: 3, durationMins: 120, roomTypeRequired: RoomTypeRequired.lab, notes: 'Pure practical course' },
  { courseType: CourseType.pure_practical, creditTheory: 0, creditLab: 2, entryType: EntryType.lab, sessionsPerWeek: 2, durationMins: 120, roomTypeRequired: RoomTypeRequired.lab, notes: 'Short practical course' },
  { courseType: CourseType.short_course, creditTheory: 2, creditLab: 0, entryType: EntryType.theory, sessionsPerWeek: 2, durationMins: 60, roomTypeRequired: RoomTypeRequired.any, notes: 'Short course theory' },
  { courseType: CourseType.short_course, creditTheory: 1, creditLab: 0, entryType: EntryType.theory, sessionsPerWeek: 1, durationMins: 120, roomTypeRequired: RoomTypeRequired.any, notes: 'Intensive short course' },
];

// ── Main Seed Function ───────────────────────────────────────────────────

async function main() {
  console.log('Starting database seed...');

  // ── Step 1: Clean database in correct dependency order ─────────────────
  // Helper to safely delete from a table that may not exist yet
  async function safeDeleteMany(model: any) {
    try {
      await model.deleteMany({});
    } catch (e: any) {
      if (e.code === 'P2021') {
        // Table does not exist — safe to ignore during initial seed
        return;
      }
      throw e;
    }
  }

  await safeDeleteMany(prisma.constraintViolationArchive);
  await safeDeleteMany(prisma.constraintViolation);
  await safeDeleteMany(prisma.timetableEntry);
  await safeDeleteMany(prisma.timetableStaging);
  await safeDeleteMany(prisma.sectionCourseAssignment);
  await safeDeleteMany(prisma.softConstraintConfig);
  await safeDeleteMany(prisma.publishedTimetable);
  await safeDeleteMany(prisma.schedulingSession);
  await safeDeleteMany(prisma.academicTerm);
  await safeDeleteMany(prisma.facultyAvailability);
  await safeDeleteMany(prisma.facultyCourseExpertise);
  await safeDeleteMany(prisma.facultyWorkloadPolicy);
  await safeDeleteMany(prisma.facultyDepartment);
  await safeDeleteMany(prisma.coursePrerequisite);
  await safeDeleteMany(prisma.curriculumCourse);
  await safeDeleteMany(prisma.courseSessionRule);
  await safeDeleteMany(prisma.roomEquipment);
  await safeDeleteMany(prisma.room);
  await safeDeleteMany(prisma.building);
  await safeDeleteMany(prisma.section);
  await safeDeleteMany(prisma.curriculum);
  await safeDeleteMany(prisma.program);
  await safeDeleteMany(prisma.course);
  await safeDeleteMany(prisma.timeSlot);
  await safeDeleteMany(prisma.faculty);
  await safeDeleteMany(prisma.user);
  await safeDeleteMany(prisma.department);

  console.log('Database cleaned.');

  // ── Step 2: Create Admin User ──────────────────────────────────────────
  const adminUser = await prisma.user.create({
    data: {
      name: 'System Administrator',
      email: 'admin@auttss.com',
      passwordHash: hashPassword('password123'),
      role: Role.admin,
      isActive: true,
    },
  });
  console.log('Admin user created:', adminUser.email);

  // ── Step 3: Create Buildings ───────────────────────────────────────────
  const buildingRecords: Record<string, number> = {};
  for (const b of BUILDINGS) {
    const created = await prisma.building.create({ data: b });
    buildingRecords[b.code] = created.buildingId;
  }
  console.log('Buildings created:', Object.keys(buildingRecords).length);

  // ── Step 4: Create Rooms with Equipment ────────────────────────────────
  const roomRecords: Record<string, number> = {};
  for (const r of ROOMS) {
    const buildingId = buildingRecords[r.buildingCode];
    const created = await prisma.room.create({
      data: {
        roomNumber: r.roomNumber,
        buildingId,
        roomType: r.roomType,
        capacity: r.capacity,
        isActive: true,
        equipment: {
          create: r.equipment.map((eq) => ({
            equipmentName: eq,
            quantity: 1,
          })),
        },
      },
    });
    roomRecords[`${r.buildingCode}-${r.roomNumber}`] = created.roomId;
  }
  console.log('Rooms created:', Object.keys(roomRecords).length);

  // ── Step 5: Create Time Slots ────────────────────────────────────────────
  const timeSlotRecords: number[] = [];
  for (const ts of TIME_SLOTS) {
    const created = await prisma.timeSlot.create({
      data: {
        dayOfWeek: ts.dayOfWeek,
        startTime: new Date(`1970-01-01T${ts.startTime}Z`),
        endTime: new Date(`1970-01-01T${ts.endTime}Z`),
        slotLabel: `${ts.dayOfWeek} ${ts.slotLabel}`,
        durationMins: ts.durationMins,
        isActive: true,
      },
    });
    timeSlotRecords.push(created.slotId);
  }
  console.log('Time slots created:', timeSlotRecords.length);

  // ── Step 6: Create Course Session Rules ─────────────────────────────────
  for (const rule of COURSE_SESSION_RULES) {
    await prisma.courseSessionRule.create({ data: rule });
  }
  console.log('Course session rules created:', COURSE_SESSION_RULES.length);

  // ── Step 7: Create Departments ─────────────────────────────────────────
  const departmentRecords: Record<string, number> = {};
  for (const dept of DEPARTMENTS) {
    const created = await prisma.department.create({ data: dept });
    departmentRecords[dept.code] = created.departmentId;
  }
  console.log('Departments created:', Object.keys(departmentRecords).length);

  // ── Step 8: Create Programs ────────────────────────────────────────────
  const programRecords: Record<string, number> = {};
  for (let i = 0; i < DEPARTMENTS.length; i++) {
    const deptCode = DEPARTMENTS[i].code;
    const deptId = departmentRecords[deptCode];
    for (const progName of PROGRAMS_PER_DEPT[i]) {
      const code = `${deptCode}-${progName.replace(/\s+/g, '').substring(0, 6).toUpperCase()}`;
      const created = await prisma.program.create({
        data: {
          departmentId: deptId,
          name: progName,
          code: code,
          totalSemesters: 8,
          isActive: true,
        },
      });
      programRecords[code] = created.programId;
    }
  }
  console.log('Programs created:', Object.keys(programRecords).length);

  // ── Step 9: Create Curricula ───────────────────────────────────────────
  const curriculumRecords: Record<number, number> = {};
  for (const [progCode, progId] of Object.entries(programRecords)) {
    const created = await prisma.curriculum.create({
      data: {
        programId: progId,
        versionLabel: 'v1.0',
        effectiveFrom: new Date('2024-01-01'),
        isActive: true,
      },
    });
    curriculumRecords[progId] = created.curriculumId;
  }
  console.log('Curricula created:', Object.keys(curriculumRecords).length);

  // ── Step 10: Create Sections ────────────────────────────────────────────
  const sectionRecords: number[] = [];
  for (const [progId, currId] of Object.entries(curriculumRecords)) {
    for (const sem of range(1, 8)) {
      for (const label of ['A', 'B']) {
        const created = await prisma.section.create({
          data: {
            curriculumId: currId,
            semesterNumber: sem,
            sectionLabel: label,
            enrollmentCount: 30 + Math.floor(Math.random() * 20),
            shift: Shift.MORNING,
            isActive: true,
          },
        });
        sectionRecords.push(created.sectionId);
      }
    }
  }
  console.log('Sections created:', sectionRecords.length);

  // ── Step 11: Create Courses ──────────────────────────────────────────────
  const courseRecords: Record<string, number> = {};
  for (const course of COURSES) {
    const deptId = departmentRecords[course.deptCode];
    const created = await prisma.course.create({
      data: {
        departmentId: deptId,
        code: course.code,
        name: course.name,
        creditTheory: course.creditTheory,
        creditLab: course.creditLab,
        courseType: course.courseType,
        requiredEquipment: course.requiredEquipment,
        maxStudentsPerSession: 60,
        isActive: true,
      },
    });
    courseRecords[course.code] = created.courseId;
  }
  console.log('Courses created:', Object.keys(courseRecords).length);

  // ── Step 12: Map Curriculum Courses ────────────────────────────────────
  const coursesByDept: Record<string, string[]> = {};
  for (const course of COURSES) {
    if (!coursesByDept[course.deptCode]) coursesByDept[course.deptCode] = [];
    coursesByDept[course.deptCode].push(course.code);
  }

  for (const [progId, currId] of Object.entries(curriculumRecords)) {
    const program = await prisma.program.findUnique({ where: { programId: Number(progId) } });
    if (!program) continue;
    const deptCode = Object.entries(departmentRecords).find(([, id]) => id === program.departmentId)?.[0];
    if (!deptCode) continue;
    const deptCourses = coursesByDept[deptCode] || [];

    // Track courses already assigned to this curriculum to avoid PK violations
    const usedCourseCodes = new Set<string>();

    for (const sem of range(1, 8)) {
      const availableCourses = deptCourses.filter((c) => !usedCourseCodes.has(c));
      const coursesPerSem = Math.min(5 + Math.floor(Math.random() * 2), availableCourses.length);
      if (coursesPerSem === 0) continue;
      const selected = pickRandomN(availableCourses, coursesPerSem);
      for (const courseCode of selected) {
        usedCourseCodes.add(courseCode);
        const courseId = courseRecords[courseCode];
        if (courseId) {
          await prisma.curriculumCourse.create({
            data: {
              curriculumId: currId,
              courseId,
              semesterNumber: sem,
              isElective: false,
            },
          });
        }
      }
    }
  }
  console.log('Curriculum courses mapped.');

  // ── Step 13: Create Faculty (50 members) ───────────────────────────────
  const facultyUserIds: number[] = [];
  const facultyRecords: number[] = [];

  for (let i = 0; i < 50; i++) {
    const firstName = FACULTY_FIRST_NAMES[i % FACULTY_FIRST_NAMES.length];
    const lastName = pickRandom(FACULTY_LAST_NAMES);
    const fullName = `${firstName} ${lastName}`;
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i + 1}@auttss.com`;
    const employeeCode = `EMP${String(i + 1).padStart(4, '0')}`;

    const user = await prisma.user.create({
      data: {
        name: fullName,
        email,
        passwordHash: hashPassword('faculty123'),
        role: Role.faculty,
        isActive: true,
      },
    });

    const facultyType = pickRandom([FacultyType.permanent, FacultyType.contractual, FacultyType.visiting]);
    let maxWeeklyHours = 12;
    if (facultyType === FacultyType.contractual) maxWeeklyHours = 9;
    if (facultyType === FacultyType.visiting) maxWeeklyHours = 6;

    const faculty = await prisma.faculty.create({
      data: {
        userId: user.userId,
        employeeCode,
        fullName,
        designation: pickRandom(DESIGNATIONS),
        maxWeeklyHours,
        facultyType,
        isActive: true,
      },
    });

    facultyUserIds.push(user.userId);
    facultyRecords.push(faculty.facultyId);

    // Create FacultyWorkloadPolicy
    await prisma.facultyWorkloadPolicy.create({
      data: {
        facultyId: faculty.facultyId,
        maxWeeklyHours: facultyType === FacultyType.permanent ? null : maxWeeklyHours,
        maxCoursesPerSem: facultyType === FacultyType.permanent ? null : (facultyType === FacultyType.visiting ? 2 : 3),
        contractStart: facultyType !== FacultyType.permanent ? new Date('2024-01-01') : null,
        contractEnd: facultyType === FacultyType.visiting ? new Date('2024-12-31') : null,
        contractRef: facultyType !== FacultyType.permanent ? `CONTRACT-${employeeCode}` : null,
        notes: null,
      },
    });

    // Assign to department
    const deptCodes = Object.keys(departmentRecords);
    const assignedDeptCode = deptCodes[i % deptCodes.length];
    await prisma.facultyDepartment.create({
      data: {
        facultyId: faculty.facultyId,
        departmentId: departmentRecords[assignedDeptCode],
        isPrimary: true,
        joinedAt: new Date('2020-01-01'),
      },
    });
  }
  console.log('Faculty created:', facultyRecords.length);

  // ── Step 14: Faculty Course Expertise ──────────────────────────────────
  for (const facultyId of facultyRecords) {
    const facultyDept = await prisma.facultyDepartment.findFirst({
      where: { facultyId },
      include: { department: true },
    });
    if (!facultyDept) continue;

    const deptCode = Object.entries(departmentRecords).find(([, id]) => id === facultyDept.departmentId)?.[0];
    if (!deptCode) continue;

    const deptCourses = coursesByDept[deptCode] || [];
    const expertiseCount = 3 + Math.floor(Math.random() * 3);
    const selectedCourses = pickRandomN(deptCourses, Math.min(expertiseCount, deptCourses.length));

    for (const courseCode of selectedCourses) {
      const courseId = courseRecords[courseCode];
      if (courseId) {
        await prisma.facultyCourseExpertise.create({
          data: {
            facultyId,
            courseId,
          },
        });
      }
    }
  }
  console.log('Faculty expertise assigned.');

  // ── Step 15: Faculty Availability ────────────────────────────────────────
  for (const facultyId of facultyRecords) {
    for (const slotId of timeSlotRecords) {
      const rand = Math.random();
      let availabilityType: AvailabilityType;
      if (rand < 0.7) availabilityType = AvailabilityType.available;
      else if (rand < 0.9) availabilityType = AvailabilityType.preferred;
      else availabilityType = AvailabilityType.unavailable;

      await prisma.facultyAvailability.create({
        data: {
          facultyId,
          slotId,
          availabilityType,
        },
      });
    }
  }
  console.log('Faculty availability created.');

  // ── Step 16: Create Academic Term ──────────────────────────────────────
  const academicTerm = await prisma.academicTerm.create({
    data: {
      label: 'Fall 2024',
      startDate: new Date('2024-09-01'),
      endDate: new Date('2024-12-31'),
      isCurrent: true,
    },
  });
  console.log('Academic term created:', academicTerm.label);

  console.log('\n✅ Database seed completed successfully!');
  console.log(`   Admin: admin@auttss.com / password123`);
  console.log(`   Faculty: 50 members`);
  console.log(`   Departments: ${DEPARTMENTS.length}`);
  console.log(`   Programs: ${Object.keys(programRecords).length}`);
  console.log(`   Curricula: ${Object.keys(curriculumRecords).length}`);
  console.log(`   Sections: ${sectionRecords.length}`);
  console.log(`   Courses: ${Object.keys(courseRecords).length}`);
  console.log(`   Rooms: ${Object.keys(roomRecords).length}`);
  console.log(`   Time Slots: ${timeSlotRecords.length}`);
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });