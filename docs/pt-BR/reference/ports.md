# Portas e URLs

::: tip Em resumo
Todos os endereços que o exemplo usa na sua máquina, e o arquivo que define cada um. Os três de que você mais precisa são a
aplicação web em `https://localhost:7061`, o KurrentDB em `http://localhost:32113` e o painel do Aspire em
`https://localhost:17032`.
:::

Uma **porta** é o número que escolhe um programa em uma máquina, o `7061` em `https://localhost:7061`. `localhost` é a
máquina que você está usando.

## Com o Aspire {#with-aspire}

Este é o jeito normal de [rodar o exemplo](/pt-BR/run/aspire). Os números continuam os mesmos de um início para outro.

| O quê | Endereço | Definido em |
|---|---|---|
| Aplicação web | `https://localhost:7061` | [Launch settings da aplicação web](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Properties/launchSettings.json) |
| Aplicação web, redireciona para o de cima | `http://localhost:5285` | O mesmo arquivo |
| Credit Check, só saúde | `http://localhost:5286` | [Launch settings do Credit Check](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/Properties/launchSettings.json) |
| Decision Engine, só saúde | `http://localhost:5287` | [Launch settings do Decision Engine](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/Properties/launchSettings.json) |
| Automated Applicants | Nenhum | Ele não tem servidor web |
| KurrentDB, para os programas e para a página web dele | `http://localhost:32113` | [`Program.cs` do AppHost](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs) |

Os dois workers só respondem em `/health` e `/alive`. Qualquer outro caminho dá `404`.

O KurrentDB usa uma porta para tudo. Os programas se conectam com `kurrentdb://localhost:32113?tls=false`, e você pode abrir
`http://localhost:32113` num navegador para ver a [página web](/pt-BR/run/look-inside) dele. Dentro do contêiner, a porta é
`2113`.

::: details O que ainda responde quando o AppHost parou
Os três programas param junto com o AppHost, então os endereços deles param de responder. O do KurrentDB continua. O
contêiner dele segue rodando e tem a porta 32113 só para si, então você ainda pode ler os eventos em
`http://localhost:32113`.
:::

## O painel do Aspire {#the-aspire-dashboard}

| O quê | Com o perfil `https` | Com o perfil `http` |
|---|---|---|
| Painel | `https://localhost:17032`, `http://localhost:15179` | `http://localhost:15179` |
| Recebe logs, métricas e traces | `https://localhost:21220` | `http://localhost:19073` |
| Informa o painel sobre os resources | `https://localhost:22183` | `http://localhost:20298` |

Todos estão nas [launch settings do AppHost](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Properties/launchSettings.json). O perfil `https` é o padrão. Você mesmo
só abre a primeira linha da tabela. O Aspire imprime um link que já faz o login.

O perfil `http` não inicia do jeito que está. O Aspire recusa endereços sem criptografia para o painel, a menos que a
variável de ambiente `ASPIRE_ALLOW_UNSECURED_TRANSPORT` seja `true`, e o perfil não a define. Defina a variável você mesmo
antes de usar esse perfil. O AppHost então inicia a aplicação web também com o perfil `http` dela, e ela só responde em
`http://localhost:5285`, sem redirecionamento.

## Um programa sozinho {#one-program-by-itself}

Com `dotnet run --project src/...`, um programa usa o primeiro perfil das suas launch settings:

| Programa | Endereço |
|---|---|
| Underwriting | `http://localhost:5285` |
| Underwriting, com `--launch-profile https` | `https://localhost:7061` e `http://localhost:5285` |
| Underwriting, com o IIS Express no Visual Studio | `http://localhost:65272` e `https://localhost:44350` |
| Credit Check | `http://localhost:5286` |
| Decision Engine | `http://localhost:5287` |

O programa também precisa do endereço de um KurrentDB rodando. [Configuração](/pt-BR/reference/configuration) mostra como
passá-lo.

## Em contêineres {#in-containers}

Os Dockerfiles são para um [servidor](/pt-BR/run/kedgr). Num contêiner, cada programa tem o seu próprio endereço de rede,
então todos podem usar a mesma porta:

| Contêiner | Porta interna | Definida em |
|---|---|---|
| Underwriting | 8080 | [Dockerfile](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Dockerfile) |
| Credit Check | 8080 | [Dockerfile](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/Dockerfile) |
| Decision Engine | 8080 | [Dockerfile](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/Dockerfile) |
| Automated Applicants | Nenhuma | [Dockerfile](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/Dockerfile) |

Eles falam HTTP simples. O que estiver na frente deles precisa cuidar do HTTPS.

## Endereços da aplicação web {#addresses-of-the-web-app}

| Caminho | O que é |
|---|---|
| `/` | A página **Applications** |
| `/Flow` | A página **How it works** |
| `/api/applications` | A [API HTTP](/pt-BR/reference/http-api) |
| `/underwritingHub` | O hub SignalR |
| `/health` | A saúde do programa e da conexão dele com o KurrentDB |
| `/alive` | Se o programa está rodando, só em Development |

## Quando uma porta está ocupada {#when-a-port-is-taken}

Pare o programa que está com ela ou mude o número no arquivo indicado nas tabelas. Nenhum programa tem o número de outro nas
suas configurações, já que o Aspire passa os endereços adiante. [Solução de problemas](/pt-BR/operations/troubleshooting)
tem mais ajuda.
