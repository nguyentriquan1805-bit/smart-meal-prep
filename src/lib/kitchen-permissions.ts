import type { DB } from "./db";
import type { Session } from "./types";
import { AppError } from "./errors";
export type KitchenPermission =
  | "RECEIVE"
  | "RECIPE"
  | "MENU"
  | "PREP"
  | "DISPATCH"
  | "MANAGE";
export async function kitchenPermissions(
  db: DB,
  s: Session,
): Promise<string[]> {
  if (s.user?.role !== "KITCHEN")
    throw new AppError("Chỉ nhân viên bếp được thực hiện thao tác này.", 403);
  return (
    (
      await db.query(
        "SELECT kitchen_permissions FROM users WHERE id=$1 AND role=$2",
        [s.user.id, "KITCHEN"],
      )
    ).rows[0]?.kitchen_permissions ?? []
  );
}
export async function requireKitchenPermission(
  db: DB,
  s: Session,
  permission: KitchenPermission,
) {
  const permissions = await kitchenPermissions(db, s);
  if (!permissions.includes(permission) && !permissions.includes("MANAGE"))
    throw new AppError(
      "Tài khoản chưa được cấp quyền " +
        permission +
        ". Liên hệ người quản lý bếp.",
      403,
    );
}
