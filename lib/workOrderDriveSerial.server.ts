export async function allocateWorkOrderDriveSerial(admin: any, organizationId: string, workOrderId: string) {
  const organization = String(organizationId || "").trim();
  const workOrder = String(workOrderId || "").trim();
  if (!organization || !workOrder) throw new Error("Work Order organization and ID are required for Drive serial allocation.");

  const { data, error } = await admin.rpc("allocate_work_order_drive_serial", {
    p_organization_id: organization,
    p_work_order_id: workOrder,
  });
  if (error) throw error;
  const serial = Number(data);
  if (!Number.isInteger(serial) || serial < 1) throw new Error("The Work Order Drive serial could not be verified.");
  return serial;
}

function requiredCode(value: string, label: string, allowSlash = false) {
  const normalized = String(value || "").trim();
  if (!normalized) throw new Error(`A ${label} is required for Drive folder naming.`);
  if (normalized === "." || normalized === ".." || /[\u0000-\u001f\u007f\\]/.test(normalized) || (!allowSlash && normalized.includes("/"))) {
    throw new Error(`The ${label} is invalid for Drive folder naming.`);
  }
  return normalized;
}

export function workOrderDriveFolderName(serialNo: number, siteCode: string, companyCode: string, woNumber: string) {
  if (!Number.isInteger(serialNo) || serialNo < 1) throw new Error("A positive Work Order Drive serial is required.");
  const site = requiredCode(siteCode, "site code");
  const company = requiredCode(companyCode, "company code");
  const number = requiredCode(woNumber, "Work Order number", true);
  return `${serialNo}.${site}/${company}/${number}`;
}

export const workOrderDrivePath = workOrderDriveFolderName;
