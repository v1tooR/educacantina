# Modernização do front-end

## Auditoria

| Área | Situação anterior | Risco da migração |
| --- | --- | --- |
| Framework, linguagem e build | React 19, TypeScript, Vite, npm e publicação estática | Baixo |
| Interface | CSS personalizado, componentes nativos, Lucide e Google Sans Flex | Baixo |
| Navegação | Entrada única, demonstração e visão autenticada, abas locais por perfil | Médio |
| Estado e sessão | React local, Supabase Auth por OTP, assinaturas de dados e consultas tipadas | Alto |
| Formulários | HTML nativo, estado local, FormData e validações de domínio | Médio |
| Administração | Componente com mais de mil linhas, listagens e métricas próprias | Médio |
| APIs e pagamentos | Supabase Data API, RPCs, Edge Functions, Asaas e leitura QR | Alto |

O problema principal da interface era a coexistência de estilos semelhantes em vários arquivos, com diferentes cores e medidas para controles equivalentes. O painel administrativo concentrava a navegação, os formulários, a emissão de cartões e o financeiro em um único arquivo. As regras de saldo, pedidos, estoque e conciliação permanecem no domínio e no backend.

## Referência e implementação

A referência visual é o portal `C:\Users\Usuario\educababykids`, particularmente `src/index.css`, `tailwind.config.ts`, `src/components/ui`, `src/components/layout` e `src/components/admin/AdminShell.tsx`.

- `src/design-system.css` concentra os tokens HSL institucionais, a fonte local Google Sans Flex e os estilos base. O azul-marinho é a cor primária, o ciano é a cor de realce e o rosa institucional é reservado a detalhes.
- Os 27 tokens do arquivo CSS da rematrícula foram conferidos com os valores locais, com correspondência integral. Os dois logotipos têm os mesmos hashes dos arquivos do portal de referência.
- `tailwind.config.ts` reproduz os tokens, raios, sombras, tipografia e animações do portal de referência.
- `src/components/ui` reúne as primitivas adaptadas da mesma base shadcn/Radix usada na rematrícula. O seletor continua nativo para favorecer o uso no celular.
- `src/components/layout/PortalLayout.tsx` adapta o cabeçalho, a sidebar e o Sheet de navegação do painel escolar para os perfis da cantina. Responsáveis e balcão conservam o acesso rápido às operações por abas.
- `src/Connected.tsx` usa o layout institucional de acesso, campos tipados e validação por React Hook Form e Zod, mantendo o processo por e-mail e OTP.
- `src/connected/admin` separa alunos, acessos, cardápio, horários, métricas e financeiro. As confirmações críticas usam diálogos Radix; notificações de sucesso e erro usam Sonner e os Alert institucionais.
- `src/connected/WalletControls.tsx` e `src/connected/PixTopup.tsx` aplicam os mesmos componentes e validações ao controle de consumo e à recarga.

React, TypeScript, Vite, Lucide, Supabase JS e ZXing permanecem. Tailwind, PostCSS, Radix Dialog/Slot/Label, CVA, clsx, tailwind-merge, Sonner, React Hook Form e Zod foram adicionados onde são utilizados. A aplicação tem uma entrada única e usa Intl com o fuso `America/Sao_Paulo`; os fluxos atuais não exigem React Router, Zustand, TanStack Table, bibliotecas de gráficos ou uma dependência adicional de datas.

## Verificação

`npm run check` executa lint, as regras de negócio, as migrações SQL em banco embarcado e o build TypeScript/Vite. `npm run test:ui` testa a demonstração e a experiência conectada com perfis e respostas de API simulados. A suíte conectada confere autenticação, compra, leitura QR, débito, recarga, gestão e formulários em larguras de 320, 390, 768 e 1440 px sem utilizar dados reais da escola. A análise de acessibilidade automatizada cobre a entrada e a gestão.
