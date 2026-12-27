# A visão geral

::: tip Em resumo
O exemplo é formado por quatro programas e um banco de dados. Os programas nunca chamam uns aos outros. Cada um
acrescenta eventos ao KurrentDB, e o KurrentDB avisa os outros. Leia esta página para saber quem escreve cada evento,
quem o lê e para que serve cada peça.
:::

## As peças {#the-pieces}

```mermaid
flowchart TB
  A["Automated Applicants"]
  K[("KurrentDB<br/>um stream por pedido")]
  C["Credit Check"]
  D["Decision Engine"]
  U["Underwriting<br/>a aplicação web"]
  B["Seu navegador"]

  A -- "grava pedidos" --> K
  K <-- "lê pedidos,<br/>grava scores" --> C
  K <-- "lê scores,<br/>grava decisões<br/>e encaminhamentos" --> D
  K <-- "lê todos os eventos,<br/>grava a decisão<br/>do analista" --> U
  U <-- "páginas e atualizações ao vivo" --> B
```

Nenhuma seta vai de um dos quatro programas direto para outro. Cada um deles só fala com o KurrentDB.

| Peça | O que é | O que faz |
|---|---|---|
| [Automated Applicants](/pt-BR/services/automated-applicants) | Um programa que roda uma vez e para | Envia quatro pedidos fictícios, um por segundo |
| [Credit Check](/pt-BR/services/credit-check) | Um [worker](https://learn.microsoft.com/dotnet/core/extensions/workers), um programa que roda em segundo plano, sem tela | Dá um score a cada pedido novo |
| [Decision Engine](/pt-BR/services/decision-engine) | Outro worker | Transforma um score em decisão, ou encaminha o pedido para uma pessoa |
| [Underwriting](/pt-BR/services/underwriting/) | Uma aplicação web | Lista todos os pedidos, recebe a decisão do analista de crédito e pode enviar um pedido para você |
| [KurrentDB](https://www.kurrent.io/) | Um event store, um banco de dados feito para eventos | Guarda todos os eventos e repassa os novos |

Um quinto programa, o [AppHost](/pt-BR/services/apphost), sobe tudo isso na sua máquina com um comando. Ele é uma
ferramenta de desenvolvimento e não participa do tratamento dos pedidos.

## Quem escreve o quê {#who-writes-what}

Cinco tipos de evento contam a história toda. Os nomes estão no passado, porque um evento é algo que já aconteceu.

| Evento | O que ele diz | Acrescentado por | Quem age sobre ele |
|---|---|---|---|
| `LoanRequested` | Alguém pediu um empréstimo | Automated Applicants, ou a aplicação web quando você simula um pedido | Credit Check |
| `CreditChecked` | O score é conhecido | Credit Check | Decision Engine |
| `ManualApprovalRequired` | Uma pessoa precisa decidir | Decision Engine | Um analista de crédito, na aplicação web |
| `LoanApproved` | A resposta é sim | Decision Engine, ou a aplicação web quando uma pessoa decide | Ninguém. A história acabou. |
| `LoanDenied` | A resposta é não | Decision Engine, ou a aplicação web quando uma pessoa decide | Ninguém. A história acabou. |

A aplicação web também lê os cinco, porque mostra todos os pedidos em todos os passos.

## Os programas nunca chamam uns aos outros {#the-programs-never-call-each-other}

Você poderia esperar que o Credit Check chamasse o Decision Engine quando tem um score. Ele não chama. O Credit Check
nem sabe que o Decision Engine existe. Ele acrescenta `CreditChecked` ao stream do pedido e passa para o próximo pedido.

Pense de novo na pasta de papel. A mesa de crédito não vai até a mesa de decisão e fica lá esperando uma resposta. Ela
põe a folha na pasta, e a pasta vai para quem cuida dos scores.

Isso tem três efeitos que você mesmo pode ver:

- **Um programa pode parar.** Enquanto o Credit Check está parado, os pedidos novos continuam chegando. Eles esperam no
  KurrentDB. Quando ele volta, trata um por um.
- **Um leitor novo não exige mudança nos outros.** Você poderia criar um quinto programa que lê `LoanDenied` e escreve
  uma carta para o solicitante. Os outros quatro nem ficariam sabendo.
- **Nada espera o fim da história.** O envio de um pedido é respondido na hora. O score e a decisão chegam depois, e a
  página muda quando eles chegam.

Também tem um custo. Nenhum lugar do código descreve o caminho inteiro. Para saber o que vem depois de um
`CreditChecked`, você precisa saber quem o lê, e é por isso que a tabela acima importa.

<div class="deeper">

**Para ir mais fundo:** [Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services) compara este desenho com
chamadas diretas e com um programa que comanda todos os outros.

</div>

## Dois jeitos de ler eventos {#two-ways-to-read-events}

Os programas leem do KurrentDB de dois jeitos diferentes, e a diferença explica muito do que você vai ver.

**O Credit Check e o Decision Engine seguem uma lista de tarefas.** O KurrentDB entrega a eles um evento depois do outro
e lembra quais já foram feitos. O worker diz "pronto" depois de cada evento. Se ele para, a lista espera onde estava.
Isso é uma [assinatura persistente](/pt-BR/concepts/persistent-subscriptions).

**A aplicação web lê o arquivo inteiro.** Cada vez que inicia, ela lê os eventos de todos os pedidos desde o primeiro,
monta a lista em memória e depois continua ouvindo os eventos novos. O ponto do arquivo em que ela está não fica
guardado em lugar nenhum. Isso é uma [assinatura catch-up](/pt-BR/concepts/catch-up-subscriptions).

Uma lista de tarefas serve para trabalho que deve ser feito uma vez. Ler o arquivo serve para uma lista que qualquer um
pode montar de novo.

## Onde cada peça fica no código {#where-each-piece-lives-in-the-code}

| Pasta | Conteúdo |
|---|---|
| `src/LoanApplication.EventSourcing.AutomatedApplicants` | Automated Applicants |
| `src/LoanApplication.EventSourcing.CreditCheck` | Credit Check |
| `src/LoanApplication.EventSourcing.DecisionEngine` | Decision Engine |
| `src/LoanApplication.EventSourcing.Underwriting.WebApp` | A aplicação web: a API, as páginas e o JavaScript delas |
| `src/LoanApplication.EventSourcing.Shared` | Os cinco eventos e o código que os transforma em dados guardados e de volta em eventos |
| `src/LoanApplication.EventSourcing.AppHost` | O programa que sobe tudo na sua máquina |
| `src/LoanApplication.EventSourcing.ServiceDefaults` | Logs, health checks e outras configurações que todos os programas compartilham |

Os quatro programas usam o projeto `Shared`, então concordam sobre o formato de cada evento. O
[mapa do projeto](/pt-BR/reference/project-map) lista todas as pastas.

## Para onde ir agora {#where-to-go-next}

- [Acompanhe um pedido](/pt-BR/guide/follow-an-application) mostra essas peças trabalhando juntas, passo a passo.
- [As ideias em palavras simples](/pt-BR/guide/key-ideas) explica cada ideia desta página em um parágrafo.
