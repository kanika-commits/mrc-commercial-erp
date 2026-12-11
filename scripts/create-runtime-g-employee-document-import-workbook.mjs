import ExcelJS from "exceljs";

const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet("Runtime G Documents");
sheet.columns = [
  { header: "Emp Id", key: "employeeCode", width: 16 },
  { header: "Name of Employee", key: "employeeName", width: 34 },
  { header: "Father's Name", key: "fatherName", width: 24 },
  { header: "Site", key: "site", width: 34 },
  { header: "PAN Card Link", key: "panLink", width: 46 },
];
sheet.addRow({
  employeeCode: "MRC0013",
  employeeName: "Runtime E2E G Employee 20261204-02",
  fatherName: "",
  site: "Runtime Synthetic Site G Master 20261203",
  panLink: { text: "Synthetic PDF", hyperlink: "https://drive.google.com/file/d/1KdksD1L1FhT2PaooAZXNcyo8VRlCPOfx/view" },
});
sheet.getRow(1).font = { bold: true };
sheet.freezePanes = "A2";
await workbook.xlsx.writeFile("output/runtime-g-employee-document-import.xlsx");
