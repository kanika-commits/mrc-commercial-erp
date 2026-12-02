import fs from "node:fs";

const usersPage = fs.readFileSync("app/admin/users/page.tsx", "utf8");
const userDetail = fs.readFileSync("app/admin/users/[id]/page.tsx", "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(usersPage.includes("useRouter"), "Admin Users must navigate after a blocked deletion");
assert(usersPage.includes("Array.isArray(result.connections)"), "Blocked deletion must be detected from the API connection inventory");
assert(usersPage.includes('focus: "connections"') && usersPage.includes('deletion: "blocked"'), "Blocked deletion must focus the connections section");
assert(usersPage.includes("return_to"), "Blocked deletion must preserve the list return state");
assert(usersPage.includes("router.push(`/admin/users/${deleteUser.id}?"), "Blocked deletion must navigate to the user details page");
assert(!usersPage.includes('setMessage("User deleted successfully.")') || usersPage.includes("if (!response.ok)"), "Deletion success must remain on the successful response path");
assert(userDetail.includes("useSearchParams") && userDetail.includes('searchParams.get("focus")'), "User details must read the connections focus request");
assert(userDetail.includes("scrollIntoView({ behavior: \"smooth\", block: \"start\" })"), "User details must scroll to connections");
assert(userDetail.includes("Where this user is still connected"), "User details must retain the connections section");
assert(userDetail.includes("deletionMessage") && userDetail.includes("Deletion was not completed"), "User details must explain blocked deletion");
assert(userDetail.includes("onClose={() => setMessage(\"\")}"), "Blocked-deletion feedback must be dismissible");

console.log("Admin user deletion navigation rules passed.");
