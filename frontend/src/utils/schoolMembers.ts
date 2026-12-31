export interface SchoolMember {
  roleTitle: string;
  fullName: string;
  email: string;
  demoPassword: string;
  role: "school_admin" | "teacher";
}

export const SCHOOL_NAME = "Trường THCS Cầu Giấy B";

export const SCHOOL_MEMBERS: SchoolMember[] = [
  {
    roleTitle: "Hiệu trưởng",
    fullName: "Vương Thị Thu Trang",
    email: "trang.ht@demo.scilingo.vn",
    demoPassword: "Admin123!",
    role: "school_admin",
  },
  {
    roleTitle: "Phó hiệu trưởng",
    fullName: "Nguyễn Thị Thu Hằng",
    email: "hang.pht@demo.scilingo.vn",
    demoPassword: "Admin123!",
    role: "school_admin",
  },
  {
    roleTitle: "Phó hiệu trưởng",
    fullName: "Trịnh Thị Hà Phương",
    email: "phuong.pht@demo.scilingo.vn",
    demoPassword: "Admin123!",
    role: "school_admin",
  },
  {
    roleTitle: "Giáo viên",
    fullName: "Phạm Thị Hải",
    email: "hai.gv@demo.scilingo.vn",
    demoPassword: "Teacher123!",
    role: "teacher",
  },
];
