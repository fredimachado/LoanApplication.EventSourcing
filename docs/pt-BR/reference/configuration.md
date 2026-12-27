# Configuração

::: tip Em resumo
O exemplo precisa de uma única configuração, o endereço do KurrentDB, e o Aspire a preenche. Esta página lista essa
configuração, todas as outras a que os programas reagem e os arquivos de onde elas vêm. No fim estão os valores fixos no
código.
:::

## Como o .NET lê configurações {#how-net-reads-settings}

A [configuração](https://learn.microsoft.com/dotnet/core/extensions/configuration) do .NET é uma lista de chaves e valores.
Uma chave pode ter partes, unidas por dois-pontos, como `ConnectionStrings:eventstore`. Um programa reúne os valores de
vários lugares. Se dois lugares definem a mesma chave, vale o último:

1. `appsettings.json`, na pasta do projeto
2. `appsettings.{Environment}.json`, por exemplo `appsettings.Development.json`
3. Variáveis de ambiente, com dois sublinhados no lugar dos dois-pontos: `ConnectionStrings__eventstore`
4. Argumentos de linha de comando, como `--ConnectionStrings:eventstore=...`

Em Development, um projeto também pode ter [user secrets](https://learn.microsoft.com/aspnet/core/security/app-secrets),
valores mantidos fora do repositório. Eles entram entre o segundo e o terceiro lugar. O exemplo não precisa de nenhum.

O **ambiente** é um nome como `Development` ou `Production`. Ele vem da variável `ASPNETCORE_ENVIRONMENT` ou
`DOTNET_ENVIRONMENT`. Sem nenhuma das duas, é `Production`. O Automated Applicants não tem servidor web e só lê a
segunda.

## A connection string {#the-connection-string}

| Chave | Variável de ambiente | Necessária para |
|---|---|---|
| `ConnectionStrings:eventstore` | `ConnectionStrings__eventstore` | Os quatro programas |

O valor é uma [connection string](https://docs.kurrent.io/clients/dotnet/v1.4/getting-started.html) do KurrentDB. O Aspire
cria uma neste formato:

```text
kurrentdb://localhost:32113?tls=false
```

`tls=false` quer dizer uma conexão sem criptografia. Para um banco de dados na sua própria máquina, tudo bem. Num servidor,
isso merece ser repensado, e [Segurança num sistema de verdade](/pt-BR/beyond/security) faz isso.

Nenhum `appsettings.json` contém essa chave. Com o [Aspire](/pt-BR/run/aspire), o AppHost define a variável para cada
programa. Se você inicia um programa sozinho, precisa defini-la. Enquanto o AppHost roda, isto usa o banco de dados dele:

```powershell
$env:ConnectionStrings__eventstore = "kurrentdb://localhost:32113?tls=false"
dotnet run --project src/LoanApplication.EventSourcing.CreditCheck
```

Sem a configuração, o Automated Applicants e a aplicação web param com esta mensagem:

```text
A KurrentDB client could not be configured. Ensure valid connection information was
provided in 'ConnectionStrings:eventstore' or either ConnectionString must be provided
in the 'Aspire:KurrentDB:Client' configuration section.
```

O Credit Check e o Decision Engine leem o valor uma segunda vez, para o cliente de assinaturas, e também param com um erro.

## Configurações do cliente do KurrentDB {#settings-of-the-kurrentdb-client}

O pacote `CommunityToolkit.Aspire.KurrentDB` tem algumas configurações próprias. O exemplo não define nenhuma delas.

| Chave | Padrão | O que faz |
|---|---|---|
| `Aspire:KurrentDB:Client:ConnectionString` | Nenhum | Usada se `ConnectionStrings:eventstore` não existir. Os dois workers precisam de `ConnectionStrings:eventstore` de qualquer forma. |
| `Aspire:KurrentDB:Client:DisableHealthChecks` | `false` | `true` tira a verificação do KurrentDB de `/health` |
| `Aspire:KurrentDB:Client:HealthCheckTimeout` | Nenhum | Quanto essa verificação pode demorar |
| `Aspire:KurrentDB:Client:DisableTracing` | `false` | `true` desliga os [traces](/pt-BR/concepts/observability) do cliente |

## Variáveis de ambiente {#environment-variables}

| Variável | Efeito | Definida por |
|---|---|---|
| `ConnectionStrings__eventstore` | O endereço do KurrentDB | AppHost, [manifestos de deploy](/pt-BR/run/kedgr), ou você |
| `ASPNETCORE_ENVIRONMENT`, `DOTNET_ENVIRONMENT` | O nome do ambiente | Launch profiles |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Para onde vão logs, métricas e traces. Sem ela, eles não são enviados. | AppHost |
| `OTEL_SERVICE_NAME` | O nome do programa nesses dados | AppHost |
| `ASPNETCORE_URLS`, `ASPNETCORE_HTTP_PORTS` | Onde o servidor web escuta | Launch profiles, AppHost, Dockerfiles |
| `ASPIRE_ALLOW_UNSECURED_TRANSPORT` | `true` deixa o Aspire usar endereços sem criptografia para o painel | O perfil `http` do AppHost |

### O que o ambiente muda {#what-the-environment-changes}

| | Development | Qualquer outro |
|---|---|---|
| `/alive` | Disponível | Não existe |
| Uma exceção não capturada na aplicação web | Página com detalhes | Página `/Error`, sem detalhes |
| Cabeçalho [HSTS](https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security) da aplicação web | Não é enviado | Enviado nas respostas HTTPS, exceto em `localhost` |
| Um corpo de requisição que a API não consegue ler | `400` com detalhes | `400` com corpo vazio |

### Variáveis do contêiner do banco de dados {#variables-of-the-database-container}

O [AppHost](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs) define a última. As outras vêm do pacote `CommunityToolkit.Aspire.Hosting.KurrentDB`:

| Variável | Valor | Efeito |
|---|---|---|
| `KURRENTDB_CLUSTER_SIZE` | `1` | Um único servidor, sem cluster |
| `KURRENTDB_NODE_PORT` | `2113` | A porta dentro do contêiner |
| `KURRENTDB_INSECURE` | `true` | Sem criptografia e sem login |
| `KURRENTDB_RUN_PROJECTIONS` | `All` | Liga as projeções |
| `KURRENTDB_START_STANDARD_PROJECTIONS` | `true` | Inicia as projeções de sistema, para os [streams `$et-`](/pt-BR/concepts/streams) serem preenchidos |
| `EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP` | `true` | Liga a interface HTTP mais antiga para ler streams |

Se você muda uma delas no AppHost, o Aspire substitui o contêiner, e os eventos que estavam nele se perdem.
[Apague os dados](/pt-BR/operations/reset) tem mais sobre isso.

## Arquivos de configuração {#settings-files}

Todo programa tem um `appsettings.json` e um `appsettings.Development.json` na sua pasta. Eles contêm pouco mais do que níveis
de log:

| Programa | Chave | Valor |
|---|---|---|
| Todos | `Logging:LogLevel:Default` | `Information` |
| Automated Applicants, Credit Check, Decision Engine | `Logging:LogLevel:Microsoft.Hosting.Lifetime` | `Information` |
| Underwriting, AppHost | `Logging:LogLevel:Microsoft.AspNetCore` | `Warning` |
| AppHost, fora do arquivo de Development | `Logging:LogLevel:Aspire.Hosting.Dcp` | `Warning` |
| Underwriting | `AllowedHosts` | `*`, qualquer nome de host |
| Underwriting, só no arquivo de Development | `DetailedErrors` | `true` |

Um **nível de log** é o tipo menos importante de mensagem que ainda é escrito. A
[página da Microsoft sobre logs](https://learn.microsoft.com/dotnet/core/extensions/logging) os lista em ordem.

Para ver mais, defina um nível numa variável, por exemplo `Logging__LogLevel__Default=Debug`.

## Launch profiles {#launch-profiles}

`dotnet run`, Visual Studio e Aspire leem o `Properties/launchSettings.json`. Um perfil nesse arquivo diz com quais endereços
e variáveis um programa inicia. Esses arquivos só são usados na máquina de quem desenvolve e não fazem parte de um programa
publicado.

| Projeto | Perfil | Endereços |
|---|---|---|
| AppHost | `https` | `https://localhost:17032`, `http://localhost:15179` |
| AppHost | `http` | `http://localhost:15179` |
| Automated Applicants | `LoanApplication.EventSourcing.AutomatedApplicants` | Nenhum |
| Credit Check | `LoanApplication.EventSourcing.CreditCheck` | `http://localhost:5286` |
| Decision Engine | `LoanApplication.EventSourcing.DecisionEngine` | `http://localhost:5287` |
| Underwriting | `http` | `http://localhost:5285` |
| Underwriting | `https` | `https://localhost:7061`, `http://localhost:5285` |
| Underwriting | `IIS Express` | `http://localhost:65272`, `https://localhost:44350` |

Todos os perfis definem o ambiente como `Development`. `dotnet run` usa o primeiro perfil, a não ser que você diga outro com
`--launch-profile`. O AppHost dá a cada programa o perfil com o mesmo nome do seu próprio, se houver um, e o primeiro nos
outros casos. Assim, um início normal usa `https` na aplicação web.

Os perfis do AppHost também definem dois endereços do painel, `DOTNET_DASHBOARD_OTLP_ENDPOINT_URL` e
`DOTNET_RESOURCE_SERVICE_ENDPOINT_URL`. [Portas e URLs](/pt-BR/reference/ports) os lista. No perfil `http` esses endereços
não têm criptografia, então esse perfil também define `ASPIRE_ALLOW_UNSECURED_TRANSPORT` como `true`.

## Valores fixos no código {#values-fixed-in-the-code}

Estes não são configurações. Para mudar um deles, você muda o código:

| Valor | O que é | Onde |
|---|---|---|
| 7 e 5 | Os limites da regra de crédito | [`DecisionEngineService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/DecisionEngineService.cs) |
| 1 a 9 | O intervalo do score aleatório | [`CreditCheckService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs) |
| 2 segundos | A pausa de um worker depois de cada evento que ele tratou | [`PersistentSubscriptionExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs) |
| 2 segundos | A espera antes de um worker assinar de novo | O mesmo arquivo |
| 1 segundo | A pausa entre os quatro pedidos | [`AutomatedLoanRequests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/AutomatedLoanRequests.cs) |
| 10 segundos | Quanto a API espera pela lista | [`ApplicationEndpoints.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs) |
| 2 segundos | A espera antes de a aplicação web assinar de novo | [`UnderwritingService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs) |
| 0 a 5 segundos | A espera antes de um navegador se reconectar | [`hub.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/hub.js) |
| `credit-check`, `decision-engine` | Os nomes dos grupos de assinatura | Os dois workers |
