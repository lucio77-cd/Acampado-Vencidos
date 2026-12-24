# Acampado-Vencidos

# Controle de Vencimentos

App web (instalável no celular) para controlar produtos perto do vencimento em supermercados.
O setor lança o que está vencendo, o gerente vê tudo numa tela só e decide o que fazer.

## Propósito

**Problema:** produtos vencem na loja, e o gerente precisa ser avisado com antecedência para colocá-los em promoção ou retirá-los.

**Como era:** os setores mandavam foto do produto, do código de barras e a quantidade num grupo de WhatsApp. As informações se perdiam na conversa, não havia filtro por mercado ou data, e ninguém sabia se um produto já tinha sido tratado.

**O que o app faz:**
- O setor digita o produto, o vencimento e a quantidade; o app registra sozinho loja, setor e horário.
- O gerente abre o dashboard no computador e, em cerca de 3 minutos, enxerga o que precisa de decisão e marca cada produto como **em promoção** ou **retirado**.
- O setor acompanha o resultado do que lançou.

**Critério de sucesso:** reduzir a quantidade de produto que vence sem que ninguém tenha decidido nada.

## Stack

- HTML, CSS e JavaScript puros (sem build, sem ambiente local)
- Firebase: Authentication (e-mail/senha) e Firestore
- Vercel (hospedagem estática) e GitHub
- Sem bibliotecas externas além do Firebase
- PWA: manifesto, service worker e ícones, para instalar no celular

## Estrutura do projeto

```
/
├── index.html            Acesso (setor por código, gerente por e-mail e senha)
├── setor.html            Tela do setor: últimos lançamentos e botão de novo produto
├── novo.html             Cadastrar produto: busca de produtos salvos, código de barras (leitor), vencimento, quantidade e quem salva
├── dashboard.html        Dashboard do gerente: calendário de vencimentos, cartões, lista de decisão e aba Tratados
├── produto.html          Página do produto: ficha completa e decisão (em promoção, retirado, desfazer)
├── subcontas.html        Gerente cria setores, gera e desativa códigos de acesso
├── produtos.html         Gerente vê o catálogo de produtos com código de barras: busca, renomear, excluir, copiar código
├── configuracao.html     Nome do mercado e prazos de alerta (atenção e crítico)
├── css/
│   └── estilo.css        Estilos de todas as telas
├── js/
│   ├── firebase.js       Inicialização do Firebase e funções de acesso usadas por todas as páginas
│   ├── util.js           Datas, urgência, cores dos setores, códigos, avisos e menu
│   ├── instalar.js       Convite discreto para instalar o app (tela de entrada)
│   ├── scanner.js        Leitor de código de barras pela câmera (BarcodeDetector do navegador)
│   ├── catalogo.js       Catálogo de produtos com cópia no aparelho (poupa leituras do Firestore)
│   ├── calendario.js     Calendário de vencimentos (agrupamento por dia, proporção por setor, HTML)
│   ├── pwa.js            Manifesto, service worker e aviso de instalação
│   └── pages/            Um script por página (index, setor, novo, dashboard, produto, produtos, subcontas, configuracao)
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
  │     nome, codigo, atualizadoEm   (catálogo do mercado: criado na primeira leitura de cada código)
  └─ lancamentos/{setorUid_produto_validade}
        chave, produtoNome, validade (AAAA-MM-DD), quantidade, responsavel, lojaNome,
        setorUid, setorNome, status ("pendente" | "promocao" | "retirado"),
        codigoBarras (opcional), diaCriacao, criadoEm, atualizadoEm
```

O **id do lançamento** é formado por setor + produto + validade. O "produto" é o código de barras (quando existe) ou o nome sem acento (até 40 caracteres). Assim, o mesmo produto com a mesma validade no mesmo setor não pode ser criado duas vezes, nem por quem burlar a tela. O mesmo produto lançado uma vez com código e outra sem código conta como dois lançamentos.

## Código de barras

- Em **Novo produto**, o botão **📷 Ler** abre a câmera e lê o código (EAN, UPC, Code 128, Code 39 e ITF). O mesmo código precisa ser lido duas vezes seguidas, para evitar leitura errada. O código também pode ser digitado ou lido por um leitor USB/Bluetooth.
- Na primeira vez que um código é salvo, o produto entra no catálogo do mercado (`produtos/{código}`). Nas próximas, ler o código preenche o nome sozinho.
- **Fluxo rápido:** na lista do setor, **📷 Ler código e lançar** abre a câmera direto. Produto conhecido volta com o nome preenchido e o cursor no vencimento; escolhida a data, o cursor vai para a quantidade e **Enter** salva. Na tela de sucesso, **📷 Ler próximo produto** limpa a tela e abre a câmera de novo.
- **Lançar de novo:** cada item da lista do setor tem esse botão; ele abre o cadastro com nome e código preenchidos, faltando só vencimento e quantidade (`novo.html?nome=...&codigo=...`).
- A **barra "Buscar produto já salvo"** lista os produtos do catálogo (e os nomes que o setor já lançou) e filtra por nome ou código; escolher um item preenche nome e código.
- O gerente vê o código no dashboard e na página do produto, com o botão **Copiar código**. Na página **Produtos** do menu ele vê o catálogo inteiro, corrige nomes errados e exclui o que não serve.
- **Leituras do Firestore:** ler um código consulta só aquele documento (1 leitura). A lista da busca fica guardada no aparelho: lida por inteiro uma vez a cada 24 horas e, nas outras aberturas, só com o que mudou. Os nomes que o setor já lançou ficam guardados por 12 horas. Produtos excluídos pelo gerente somem da busca de cada aparelho em até 24 horas.
- A leitura pela câmera usa o `BarcodeDetector` do navegador. O suporte varia por aparelho e sistema (a MDN o marca como disponibilidade limitada), então **teste nos celulares reais dos setores**. Onde ele não existe, os botões de câmera somem e o código é digitado ou lido por leitor USB/Bluetooth.
- **Como a leitura é aceita:** EAN-8, EAN-13, UPC-A e GTIN-14 com dígito verificador certo valem na primeira leitura. Se o dígito estiver errado, o app pede para aproximar e só aceita se o mesmo código aparecer 3 vezes (código interno da loja pode não ter dígito verificador). Outros formatos (Code 128, Code 39 etc.) precisam do mesmo código duas vezes em até 2,5 segundos, não necessariamente em quadros seguidos.
- **Na tela do leitor:** a câmera pede foco contínuo e resolução alta quando o aparelho permite, e mostra **lanterna** e **zoom** quando existirem. A leitura alterna entre o quadro inteiro e um recorte central, o que ajuda com código pequeno. Mensagens na tela dizem o que está acontecendo (por exemplo, "Leitura incompleta" ou, depois de 7 segundos sem achar nada, uma dica). Há também um campo para **digitar o código ali mesmo**, caso a câmera não pegue.
- A câmera precisa estar liberada em `vercel.json` (`Permissions-Policy: camera=(self)`), e as **regras do Firestore** (`firestore.rules`) precisam ser publicadas de novo no console do Firebase.

## Fluxo

### Setor (celular)

1. Abre o link e entra com o **código de acesso** de 8 caracteres. Na própria tela de entrada, um link discreto ("Instalar o app neste aparelho") instala o app: no Android/Chrome abre o instalador do navegador; no iPhone mostra o passo a passo do Safari. Ele some se o app já estiver instalado.
2. Vê os últimos lançamentos do setor (7 dias), com o status que o gerente marcou.
3. Toca em **Novo produto** e preenche, tudo à mão:
   1. **Quem está salvando** (o nome fica guardado no aparelho), **data** (hoje, ou até 6 dias atrás), **produto** (o app sugere os nomes que o setor já lançou), **vencimento** e **quantidade**.
   2. **Loja, setor e horário** são preenchidos automaticamente; o horário vem do servidor.
   3. Salva e escolhe **Lançar outro produto**, sem recarregar a página.
4. Se o mesmo produto (mesmo nome) já foi lançado com o mesmo vencimento, o app avisa na hora. Se a quantidade estiver errada, dá para corrigi-la enquanto o lançamento estiver pendente.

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

## Vencidos perdidos

- **Setor:** a tela de lançamentos mostra **Vencidos para retirar** (todos os vencidos ainda não retirados, de qualquer data de lançamento). **Retirar vencido** pede quantidade real e foto. **Lançar perdido** (aba Vencidos perdidos) serve para o que não estava na lista. Depois de enviado, o setor só consulta.
- **Gerente:** menu **Vencidos perdidos** (`perdas.html`), com o mesmo login de sempre. Decide **Troca fornecedor** (Aguardando coleta, depois Concluído) ou **Descarte**. **Corrigir decisão** devolve para Aguardando gerente, mantendo o histórico.
- **Dados:** `mercados/{m}/perdidos/{id}` (registro e miniatura) e `mercados/{m}/fotos/{id}` (foto comprimida, no próprio Firestore, sem Storage). Retirada vinda da lista usa o id do lançamento, que não duplica. Nada é apagado.
- **Travas:** vencido não pode ser excluído, marcado em promoção nem como "retirado" sem o registro da perda.
- Ao atualizar, **publique `firestore.rules`** no console do Firebase junto com o deploy.

## Visual

As cores vêm do logo: azul `#3d4096` (principal) e vermelho `#e53935` (detalhes e botão de promoção). As variáveis ficam no começo de `css/estilo.css`. O logo é um SVG feito à mão (`icons/logo.svg`), sem imagem externa, e os ícones do app usam a mesma tenda e o A.

## Calendário de vencimentos e cores dos setores

No topo do dashboard, a **visão panorâmica do vencimento** responde: *o que vence nos próximos dias, e de qual setor?*
- Cada setor tem uma cor (escolhida automaticamente ao criar; o gerente troca em **Setores**, no círculo colorido ao lado do nome). O novo código de um setor mantém a cor dele.
- O calendário tem um quadrado por dia, com filtro de 7, 14 ou 30 dias. Dentro do quadrado, faixas coloridas mostram a proporção de produtos de cada setor, com a porcentagem. O número no canto é o total de produtos do dia.
- O quadrado "Vencidos" reúne o que já passou da validade e continua pendente.
- Tocar num dia abre a lista de produtos; tocar num produto abre a página dele (`produto.html`), onde o gerente decide. O botão "Voltar ao calendário" volta para o mesmo dia (o dia fica no endereço, `#AAAA-MM-DD`).
- O filtro de setor do dashboard também vale para o calendário. A proporção é pelo número de produtos (lançamentos), não pela quantidade de unidades.

## Ciência do gerente

O app não sabe se o produto foi vendido: ele serve para o gerente acompanhar o que está perto de vencer e decidir colocar em promoção no sistema. Por isso cada produto tem um botão **✔ Estou ciente** (na lista do dashboard e na página do produto), que grava `cienteEm` e `cienteUid` no lançamento (o horário vem do servidor).
- O cartão **Sem ciência** do dashboard conta e filtra o que o gerente ainda não confirmou. No calendário, um ponto vermelho no quadrado do dia avisa que há produto sem ciência, e a lista do dia marca esses produtos.
- Decidir (em promoção ou retirado) também conta como ciência.
- Desfazer a decisão não apaga a ciência.

## Desafios e decisões

**Código de barras opcional, sem foto.** Padaria, açougue e hortifruti nem sempre têm código de barras, e a leitura da foto errava com impressão apagada. Decisão: o código é opcional e o produto continua sendo identificado pelo nome (sem acento e em minúsculas). "Iogurte Natural" e "iogurte  natural" contam como o mesmo; grafias diferentes viram produtos diferentes. As sugestões de nome e a busca de produtos salvos ajudam a manter a mesma grafia, e quem lê o código reaproveita o nome já salvo. A leitura usa só o recurso do navegador, sem bibliotecas externas, o que mantém a página leve e a política de segurança restrita; em navegadores sem esse recurso o código é digitado.

## Próximos passos possíveis

- Guardar lançamentos no aparelho quando não houver internet e enviar depois.
- Campo de preço para priorizar promoções pelo valor.
- Aviso automático ao gerente (por exemplo, resumo diário).
- Vários mercados na mesma conta, com filtro por mercado.
- Relatório do que foi retirado e do que foi vendido em promoção.
