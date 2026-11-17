# ADR 0002 — Offline-first com PWA (não app nativo no início)

- **Status:** aceito
- **Data:** 2026-11-17
- **Decisores:** arquitetura, produto, offline

## Contexto
O uso principal é no campo, com sinal instável ou inexistente. O público usa celular Android de faixa média e não instala apps com facilidade. Precisamos de uma base de código só e ciclos de release rápidos.

## Decisão
Construir um **PWA** com banco local (IndexedDB/Dexie), service worker e outbox. O app funciona offline por padrão. App nativo só será considerado se houver bloqueio técnico comprovado (ex.: background sync no iOS, BLE para RFID).

## Alternativas consideradas
1. **App nativo (React Native/Flutter)** — melhor acesso a hardware, porém dois deploys, mais custo e atrito de instalação.
2. **PWA "cache only"** — mais simples, mas não permite escrita offline confiável.
3. **PWA offline-first** — escrita local, sync próprio, instalação pela tela inicial.

## Consequências
**Positivas:** um código, deploy imediato, instalação sem loja, funciona em Android antigo.
**Negativas:** limitações de background sync (especialmente iOS), push limitado, necessidade de motor de sync próprio e testes de caos.

## Como reverter
Se o nativo for inevitável, o backend e o protocolo de sync permanecem; apenas o cliente é reescrito. O custo é concentrado no app, não no domínio.
