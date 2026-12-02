# Build from the repository root: docker build -f src/LoanApplication.EventSourcing.Underwriting.WebApp/Dockerfile .
FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
ARG BUILD_CONFIGURATION=Release
WORKDIR /src

COPY ["src/LoanApplication.EventSourcing.ServiceDefaults/LoanApplication.EventSourcing.ServiceDefaults.csproj", "src/LoanApplication.EventSourcing.ServiceDefaults/"]
COPY ["src/LoanApplication.EventSourcing.Shared/LoanApplication.EventSourcing.Shared.csproj", "src/LoanApplication.EventSourcing.Shared/"]
COPY ["src/LoanApplication.EventSourcing.Underwriting.WebApp/LoanApplication.EventSourcing.Underwriting.WebApp.csproj", "src/LoanApplication.EventSourcing.Underwriting.WebApp/"]
RUN dotnet restore "src/LoanApplication.EventSourcing.Underwriting.WebApp/LoanApplication.EventSourcing.Underwriting.WebApp.csproj"

COPY ["src/LoanApplication.EventSourcing.ServiceDefaults/", "src/LoanApplication.EventSourcing.ServiceDefaults/"]
COPY ["src/LoanApplication.EventSourcing.Shared/", "src/LoanApplication.EventSourcing.Shared/"]
COPY ["src/LoanApplication.EventSourcing.Underwriting.WebApp/", "src/LoanApplication.EventSourcing.Underwriting.WebApp/"]
RUN dotnet publish "src/LoanApplication.EventSourcing.Underwriting.WebApp/LoanApplication.EventSourcing.Underwriting.WebApp.csproj" \
    -c "$BUILD_CONFIGURATION" -o /app/publish --no-restore -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS final
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
USER $APP_UID
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "LoanApplication.EventSourcing.Underwriting.WebApp.dll"]
