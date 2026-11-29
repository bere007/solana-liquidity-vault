import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="text-sm font-medium text-accent">Ошибка 404</p>
      <h1 className="mt-2 text-3xl font-semibold">Страница не найдена</h1>
      <p className="mt-3 text-muted">Такого адреса в Liquidity Vault нет. Вернитесь к vault и продолжите оттуда.</p>
      <Link href="/" className="mt-6 inline-flex h-11 items-center rounded-xl bg-accent px-5 text-sm font-medium text-accent-foreground hover:bg-accent-hover">
        На главную
      </Link>
    </div>
  );
}
