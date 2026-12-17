# Acampado-Vencidos

# Controle de Vencimentos

App web (instalável no celular) para controlar produtos perto do vencimento em supermercados.
O setor lança o que está vencendo, o gerente vê tudo numa tela só e decide o que fazer.

## Propósito

**Problema:** produtos vencem na loja, e o gerente precisa ser avisado com antecedência para colocá-los em promoção ou retirá-los.

**Como era:** os setores mandavam foto do produto, do código de barras e a quantidade num grupo de WhatsApp. As informações se perdiam na conversa, não havia filtro por mercado ou data, e ninguém sabia se um produto já tinha sido tratado.

**O que o app faz:**
- O setor lê o código de barras, fotografa o rótulo, confirma validade e lote e informa a quantidade.
- O gerente abre o dashboard no computador e, em cerca de 3 minutos, enxerga o que precisa de decisão e marca cada produto como **em promoção** ou **retirado**.
- O setor acompanha o resultado do que lançou.

**Critério de sucesso:** reduzir a quantidade de produto que vence sem que ninguém tenha decidido nada.

## Stack

- HTML, CSS e JavaScript puros (sem build, sem ambiente local)
- Firebase: Authentication (e-mail/senha) e Firestore
- Vercel (hospedagem estática) e GitHub
- Bibliotecas externas via CDN: leitor de código de barras (ZXing, só quando o navegador não tem leitor nativo) e leitura de texto da foto (Tesseract.js)
- PWA: manifesto, service worker e ícones, para instalar no celular

## Estrutura do projeto

```
/
├── index.html            Acesso (setor por código, gerente por e-mail e senha)
├── setor.html            Tela do setor: últimos lançamentos e botão de novo produto
├── novo.html             Salvar produto: código de barras, foto do rótulo, validade, lote, quantidade
├── dashboard.html        Dashboard do gerente: calendário de vencimentos, cartões, lista de decisão e aba Tratados
├── produto.html          Página do produto: ficha completa e decisão (em promoção, retirado, desfazer)
├── subcontas.html        Gerente cria setores, gera e desativa códigos de acesso
├── configuracao.html     Nome do mercado e prazos de alerta (atenção e crítico)
├── css/
│   └── estilo.css        Estilos de todas as telas
├── js/
│   ├── firebase.js       Inicialização do Firebase e funções de acesso usadas por todas as páginas
│   ├── util.js           Datas, urgência, cores dos setores, códigos, avisos e menu
│   ├── calendario.js     Calendário de vencimentos (agrupamento por dia, proporção por setor, HTML)
│   ├── pwa.js            Manifesto, service worker e aviso de instalação
│   └── pages/            Um script por página (index, setor, novo, dashboard, produto, subcontas, configuracao)
├── manifest.webmanifest  Dados do app instalável
├── sw.js                 Service worker (rede primeiro, cópia local como reserva)
├── icons/
│   ├── logo.svg          Logo do Acampado Supermercados desenhado em SVG (topo das telas e login)
│   ├── icon.svg
│   └── icon-maskable.svg
├── firestore.rules       Regras de segurança (copiar para o console do Firebase)
├── vercel.json           Cabeçalhos de segurança (CSP completa em modo Report-Only)
└── README.md
```

## Modelo de dados (Firestore)

```
usuarios/{uid}
    tipo ("gerente" | "setor"), mercadoId, setorNome, ativo

mercados/{mercadoId}
    nome, gerenteUid, diasAtencao, diasCritico
  ├─ setores/{uid do setor}
  │     nome, codigo, ativo, cor (#rrggbb, usada no calendário)
  ├─ produtos/{código de barras}
  │     nome                      (catálogo: o nome é digitado uma vez só)
  └─ lancamentos/{setorUid_codigoBarras_validade}
        codigoBarras, produtoNome, validade (AAAA-MM-DD), lote, quantidade,
        setorUid, setorNome, status ("pendente" | "promocao" | "retirado"),
        diaCriacao, criadoEm, atualizadoEm
```

O **id do lançamento** é formado por setor + código de barras + validade. Assim, o mesmo produto com a mesma validade no mesmo setor não pode ser criado duas vezes, nem por quem burlar a tela.

## Fluxo

### Setor (celular)

1. Abre o app e entra com o **código de acesso** de 8 caracteres.
2. Vê os últimos lançamentos do setor (7 dias), com o status que o gerente marcou.
3. Toca em **Novo produto**:
   1. Lê o código de barras com a câmera, ou digita.
   2. Se o produto já existe, o nome aparece sozinho. Se for novo, digita o nome uma vez.
   3. Fotografa o rótulo. O app lê validade e lote, e a pessoa **confirma ou corrige**. A foto não é salva.
   4. Informa a quantidade e salva.
4. Se o produto já foi lançado, o app avisa na hora. Se a quantidade estiver errada, dá para corrigi-la enquanto o lançamento estiver pendente.
5. Mercado, setor e horário são preenchidos automaticamente.

### Gerente (computador)

1. Entra com e-mail e senha e cai no **Dashboard**.
2. Lê os quatro cartões: vencidos, críticos, atenção e sem decisão.
3. Percorre a lista, ordenada pelos mais urgentes, e marca cada produto como **Em promoção** ou **Retirado**, com um toque.
4. Usa o filtro por setor e a aba **Tratados** para conferir ou desfazer decisões.
5. Em **Setores**, cria setores e códigos de acesso. Em **Configuração**, ajusta os prazos de alerta.

### Estados de um lançamento

```
pendente ──► em promoção ──► retirado
    ▲              │             │
    └──────────────┴─────────────┘   (o gerente pode desfazer)
```

Urgência (calculada pelos dias restantes e pelos prazos da configuração, padrão 7 e 3 dias):
vencido (menos de 0), crítico (até o prazo crítico), atenção (até o prazo de atenção).

## Visual

As cores vêm do logo: azul `#3d4096` (principal) e vermelho `#e53935` (detalhes e botão de promoção). As variáveis ficam no começo de `css/estilo.css`. O logo é um SVG feito à mão (`icons/logo.svg`), sem imagem externa, e os ícones do app usam a mesma tenda e o A.

## Calendário de vencimentos e cores dos setores

No topo do dashboard, a **visão panorâmica do vencimento** responde: *o que vence nos próximos dias, e de qual setor?*
- Cada setor tem uma cor (escolhida automaticamente ao criar; o gerente troca em **Setores**, no círculo colorido ao lado do nome). O novo código de um setor mantém a cor dele.
- O calendário tem um quadrado por dia, com filtro de 7, 14 ou 30 dias. Dentro do quadrado, faixas coloridas mostram a proporção de produtos de cada setor, com a porcentagem. O número no canto é o total de produtos do dia.
- O quadrado "Vencidos" reúne o que já passou da validade e continua pendente.
- Tocar num dia abre a lista de produtos; tocar num produto abre a página dele (`produto.html`), onde o gerente decide. O botão "Voltar ao calendário" volta para o mesmo dia (o dia fica no endereço, `#AAAA-MM-DD`).
- O filtro de setor do dashboard também vale para o calendário. A proporção é pelo número de produtos (lançamentos), não pela quantidade de unidades.

## Desafios e decisões

**Ler a validade da foto.** Impressão de validade em embalagem costuma ser apagada, curvada ou em jato de tinta, e a leitura automática erra. Decisão: o app só preenche os campos, a pessoa confirma antes de salvar. Como não guardamos a foto, não há como conferir depois, então a confirmação é obrigatória. Há também um botão "Ver texto lido" para calibrar a leitura com produtos reais.

**Código de barras em vários celulares.** O leitor nativo do Chrome (Android) é rápido, mas não existe no iPhone. O app usa o nativo quando disponível e baixa uma biblioteca quando não. Digitar o código sempre funciona.

**Evitar produto repetido.** Em vez de somar ou substituir quantidades, o app impede o duplicado: mostra os últimos lançamentos e avisa antes de salvar. A garantia final está no id do lançamento e nas regras de segurança.

**Entrar só com um código.** O Firebase exige e-mail e senha, então o código do setor vira os dois por trás. O gerente cria a conta do setor usando um segundo app do Firebase, para não ser deslogado. Consequência: **gerar novo código cria uma conta nova**. O histórico antigo continua no dashboard, mas some da tela do setor.

**Segurança sem servidor.** A chave do Firebase no código é pública por natureza. Quem protege os dados são as regras do Firestore: o setor só vê e altera os próprios lançamentos pendentes, e só o gerente decide o status. O primeiro gerente é identificado pelo UID, definido na função `ehDono()` de `firestore.rules`.

**Cabeçalhos de segurança.** O `vercel.json` aplica em todas as páginas `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (câmera só no próprio site) e uma CSP mínima (`frame-ancestors`, `object-src`, `base-uri`, `form-action`). A CSP completa, que limita de onde vêm scripts, estilos e conexões, está em modo **Report-Only**: ela só registra violações no console (F12), sem bloquear nada, porque a leitura da validade (Tesseract) carrega worker, WebAssembly e idioma de outros endereços e isso precisa ser conferido num navegador antes. Para ativar: abra cada tela (inclusive a câmera e a leitura da foto), confira que nenhuma mensagem "[Report Only]" aparece e troque a chave `Content-Security-Policy-Report-Only` por `Content-Security-Policy` no `vercel.json`. É por isso que o código de cada página fica em `js/pages/`, sem scripts inline.

**Sem ambiente local nem ferramenta de build.** Tudo usa módulos do navegador e bibliotecas por CDN, com versão fixa para o Firebase. Os arquivos são editados inteiros, pelo GitHub.

**Consultas sem índices compostos.** As consultas foram pensadas para funcionar apenas com filtros de igualdade e ordenações simples. Se o Firebase pedir um índice, a tela do setor usa uma consulta alternativa automaticamente.
As exceções são duas consultas do dashboard, que usam índices compostos na coleção `lancamentos`:
- **Pendentes** (lista de decisão): `status` crescente e `validade` crescente. O servidor manda só o que vence nos próximos 30 dias (ou no prazo de alerta, se for maior), no máximo 500, e uma contagem do que ficou fora. Sem o índice, o dashboard volta a baixar todos os pendentes.
- **Tratados**: `status` crescente e `atualizadoEm` decrescente. Sem o índice, a aba usa a consulta anterior (os 60 itens mais recentemente alterados).

Para criar cada índice, abra o dashboard e use o link que o Firebase mostra no console do navegador (F12).

**Dashboard lido em 3 minutos.** A tela mostra só o que precisa de decisão (pendentes dentro do prazo de alerta), organizado por urgência, com um toque por decisão. O resto fica na aba Tratados.

**Atualização do app instalado.** O service worker busca primeiro na internet e só usa a cópia local se estiver sem conexão. Assim, mudanças publicadas no GitHub chegam aos celulares sem precisar limpar nada.

## Limitações conhecidas

- **Sem internet, o app abre, mas não salva lançamentos.** Em áreas de sinal fraco (como câmara fria), pode ser necessário guardar no aparelho e enviar depois. Isso ainda não existe.
- **A leitura da validade não é confiável sozinha.** Depende de boa luz, proximidade e da qualidade da impressão.
- **Um mercado por conta.** A estrutura já separa mercados, mas hoje o sistema cria e usa um único mercado (`mercado1`).
- **A lista de decisão ordena só por data.** Não há preço do produto, então não dá para priorizar pelo valor do que pode ser perdido.
- **O gerente só vê o que está dentro do prazo de alerta.** Pendentes mais distantes aparecem apenas como uma contagem.
- **Sem notificações.** O gerente precisa abrir o dashboard.

## Como configurar

1. **Firebase:** criar o projeto, ativar **Authentication → E-mail/senha**, criar o **Firestore** (modo produção) e publicar as regras de `firestore.rules`.
2. **UID do gerente:** criar o usuário gerente em Authentication, copiar o UID e colocá-lo na função `ehDono()` das regras.
3. **Código:** colocar sua configuração do Firebase em `js/firebase.js`.
4. **Vercel:** importar o repositório do GitHub, sem comando de build. Cada alteração no GitHub publica sozinha.
5. **Primeiro acesso:** entrar como gerente. O sistema cria o mercado com alerta de 7 dias (atenção) e 3 dias (crítico). Depois, criar os setores em **Setores**.
6. **Instalar no celular:** Android pelo Chrome (Instalar app), iPhone pelo Safari (Compartilhar, Adicionar à Tela de Início).

## Próximos passos possíveis

- Guardar lançamentos no aparelho quando não houver internet e enviar depois.
- Campo de preço para priorizar promoções pelo valor.
- Aviso automático ao gerente (por exemplo, resumo diário).
- Vários mercados na mesma conta, com filtro por mercado.
- Relatório do que foi retirado e do que foi vendido em promoção.
- Ajustar a leitura da validade com base nos produtos reais do mercado.
