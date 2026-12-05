import { UserHeader } from "@/components/common/user-header";

export default function UserLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <UserHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-28 pt-5 sm:pt-8">{children}</main>
    </div>
  );
}
