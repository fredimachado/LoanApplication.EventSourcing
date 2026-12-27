# Rode com o Aspire

::: tip Em resumo
Um comando, `aspire start`, sobe o KurrentDB e os quatro programas. O Aspire espera o KurrentDB ficar pronto antes de
iniciar quem depende dele e oferece um painel para você observar cada peça. O KurrentDB continua rodando depois que você
para o resto, então os seus pedidos ainda estarão lá na próxima vez.
:::

## O que o Aspire faz {#what-aspire-does}

O exemplo é formado por quatro programas e um banco de dados. Subir tudo à mão significa rodar o KurrentDB com as
configurações certas, esperar por ele e abrir quatro terminais com o endereço certo em cada um. O
[Aspire](https://aspire.dev/) faz isso por você.

Pense em quem abre o banco de manhã. Essa pessoa destranca primeiro a sala do arquivo, depois deixa a equipe entrar e
diz a cada mesa onde fica o arquivo. O **AppHost** do Aspire é essa pessoa. Ele é um pequeno programa em C#,
[`LoanApplication.EventSourcing.AppHost`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs),
que lista cada peça e do que ela precisa. O Aspire chama cada peça de **resource** (recurso).

```csharp
var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true");
// ...
builder.AddDotnetProject("credit-check", "../LoanApplication.EventSourcing.CreditCheck")
    .WithReference(eventstore)
    .WaitFor(eventstore);
```

`AddKurrentDB` roda o KurrentDB num contêiner, na porta 32113. O resource se chama `eventstore` porque o KurrentDB antes
se chamava EventStoreDB. `WithReference` diz ao Credit Check onde está o KurrentDB, na forma de uma
[connection string](/pt-BR/reference/configuration). `WaitFor` segura o Credit Check até o KurrentDB estar rodando e
saudável. Os outros três programas têm as mesmas duas linhas.

## Suba o exemplo {#start-it}

Confira se o Docker está rodando. Depois, na raiz do repositório, rode:

```sh
aspire start
```

Ele compila o código, sobe tudo em segundo plano e mostra um link para o painel. A primeira vez demora mais, porque o
Docker baixa a imagem do KurrentDB. Sem a CLI do Aspire, use o `dotnet`:

```sh
dotnet run --project src/LoanApplication.EventSourcing.AppHost
```

| Comando | Onde roda | Como parar |
|---|---|---|
| `aspire start` | Em segundo plano. Você recebe o terminal de volta. | `aspire stop` |
| `aspire run` | No seu terminal | **Ctrl+C** |
| `dotnet run --project ...` | No seu terminal | **Ctrl+C** |

Os três rodam o mesmo AppHost. A CLI do Aspire o encontra pelo
[`aspire.config.json`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/aspire.config.json) na
pasta raiz. Numa IDE, defina `LoanApplication.EventSourcing.AppHost` como projeto de inicialização e rode.

## O que sobe, e em que ordem {#what-starts-and-in-what-order}

```mermaid
flowchart TB
  K["eventstore<br/>KurrentDB"]
  A["automated-applicants"]
  C["credit-check"]
  D["decision-engine"]
  U["underwriting-webapp"]
  K -- "saudável" --> A & C & D & U
```

1. O Aspire inicia o contêiner `eventstore`, ou o encontra ainda rodando da última vez.
2. Ele confere a saúde do banco de dados lendo o último evento que o KurrentDB guardou. Até isso funcionar, os quatro
   programas aparecem como em espera.
3. Ele inicia os quatro programas juntos. Não há ordem entre eles.
4. O `automated-applicants` envia os seus quatro pedidos, um por segundo, e para. A linha dele então diz que ele
   terminou, e é isso mesmo que ela deve dizer.

Os programas não precisam de uma ordem. Um pedido enviado antes de o Credit Check estar no ar espera no KurrentDB. Há
uma exceção, na primeiríssima vez.

::: warning A primeira subida pode deixar um pedido para trás
O Credit Check e o Decision Engine criam, cada um, a sua lista de tarefas no KurrentDB, uma
[assinatura persistente](/pt-BR/concepts/persistent-subscriptions), na primeira vez que iniciam. Uma lista nova começa
no fim do stream, então só cobre os eventos guardados depois desse momento. O Automated Applicants inicia no mesmo
instante. Se ele guardar o pedido de Alice Spencer antes de o Credit Check ter criado a lista, ninguém nunca dá um
score a esse pedido, e ele fica em **Submitted**.

Isso só pode acontecer enquanto o KurrentDB está vazio. Nas próximas vezes as listas já existem e não perdem nada.
:::

## O painel {#the-dashboard}

O painel (dashboard) é uma página web em que você observa o exemplo rodando. Abra pelo link que o comando mostra. O link
leva um token de login, então ele já autentica você. O endereço vem das
[configurações de execução](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Properties/launchSettings.json)
do AppHost: `https://localhost:17032`.

A primeira página lista cada resource com o seu estado e os seus endereços:

| Resource | Endereço | O que responde ali |
|---|---|---|
| `underwriting-webapp` | `https://localhost:7061` | A aplicação web. Comece por aqui. |
| `eventstore` | `http://localhost:32113` | O KurrentDB e as páginas web dele |
| `credit-check` | `http://localhost:5286` | Só health checks |
| `decision-engine` | `http://localhost:5287` | Só health checks |
| `automated-applicants` | Nenhum | Nada. Ele não tem servidor web. |

Clique no endereço do `underwriting-webapp` para abrir a aplicação web e depois siga [Experimente](/pt-BR/run/try-it).
[Olhe por dentro](/pt-BR/run/look-inside) trata do resto do painel e das páginas do KurrentDB.

## Mais quatro pedidos {#four-more-applications}

O Automated Applicants envia os seus quatro pedidos cada vez que roda. Para ter mais quatro, inicie-o de novo pela linha
dele no painel, ou pela CLI:

```sh
aspire resource automated-applicants start
```

As pessoas são as mesmas quatro, mas cada pedido ganha um id novo e um stream próprio. O botão **Simulate application**
da aplicação web acrescenta um pedido de cada vez.

## O que fica quando você para {#what-stays-when-you-stop}

Parar o AppHost para os quatro programas. Não para o KurrentDB, porque o AppHost dá a esse contêiner um
[tempo de vida persistente](https://aspire.dev/app-host/resource-lifetimes/). O contêiner continua rodando, e a próxima
subida o encontra com todos os eventos. A aplicação web os lê de novo e mostra a mesma lista.

Os eventos vivem dentro desse contêiner. O AppHost não dá a ele um
[volume](https://docs.docker.com/engine/storage/volumes/), que é um armazenamento que sobrevive ao contêiner. Então os
pedidos duram exatamente o mesmo que o contêiner, e ele acaba antes do que você talvez espere.

::: warning Um contêiner do KurrentDB parado é substituído, não reiniciado
Quando o Aspire sobe e encontra o contêiner `eventstore` parado, ele o remove e cria outro, vazio. Os seus pedidos vão
embora com o antigo. Isso acontece depois que você reinicia o computador ou o Docker, porque nada inicia o contêiner de
novo sozinho. Também acontece se você parar e iniciar o `eventstore` pelo painel.

Um contêiner que ainda está rodando é mantido, a menos que as configurações dele no AppHost tenham mudado.
:::

Para um exemplo, tudo bem. Recomeçar só custa pessoas fictícias.

::: details De onde vem a regra da substituição
O Aspire roda contêineres por meio de um programa chamado [DCP](https://github.com/microsoft/dcp). Quando um contêiner
persistente já existe, o DCP compara as configurações dele com as que foram pedidas. Ele só assume o contêiner quando as
configurações batem e o contêiner está rodando. Senão, remove o contêiner e cria um novo. Você pode ler isso em
`handleNewContainer`, em
[`container_controller.go`](https://github.com/microsoft/dcp/blob/v0.27.3/controllers/container_controller.go).

Para manter os eventos de vez, o AppHost acrescentaria um volume com `WithDataVolume()`, que o pacote do KurrentDB
oferece. [Backups e alta disponibilidade](/pt-BR/beyond/backup) mostra do que mais os dados de verdade precisam.
:::

Para jogar os dados fora de propósito, veja [Apague os dados](/pt-BR/operations/reset).

<div class="deeper">

**Para ir mais fundo:** [AppHost e service defaults](/pt-BR/services/apphost) percorre os dois projetos linha por linha.
[Portas e URLs](/pt-BR/reference/ports) lista cada endereço e onde ele é definido.

</div>

## Saiba mais {#learn-more}

- Aspire, [What is Aspire?](https://aspire.dev/get-started/what-is-aspire/)
- Aspire, [Resource lifetimes](https://aspire.dev/app-host/resource-lifetimes/)
- Aspire, [aspire start](https://aspire.dev/reference/cli/commands/aspire-start/)
