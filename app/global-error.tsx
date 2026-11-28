"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="pt-BR">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 16,
          fontFamily: "system-ui, sans-serif",
          background: "#f7f7f2",
          color: "#17231b",
        }}
      >
        <main
          style={{
            maxWidth: 420,
            width: "100%",
            background: "#fff",
            border: "1px solid #e5e3d9",
            borderRadius: 12,
            padding: 32,
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: 20, margin: 0 }}>Algo deu errado</h1>
          <p style={{ fontSize: 14, color: "#5b6b60", marginTop: 8 }}>
            Não foi possível carregar o AgroGestor. Tente novamente.
          </p>
          {error.digest ? (
            <p style={{ fontSize: 11, color: "#8a958d", marginTop: 8 }}>
              Código: {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 20,
              width: "100%",
              height: 44,
              border: 0,
              borderRadius: 8,
              background: "#275232",
              color: "#fff",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Tentar novamente
          </button>
        </main>
      </body>
    </html>
  );
}
