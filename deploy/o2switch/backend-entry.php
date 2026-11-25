<?php

// GROOPOO_RELEASE: __RELEASE_PATH__
// This file activates code only. Configuration, dependencies and keys stay shared.
$site = __DIR__;
$projectDir = $site.'/__RELEASE_PATH__';
$sharedDir = $site.'/_groopoo_api';

$_SERVER['APP_ENV'] = $_ENV['APP_ENV'] = 'prod';
$_SERVER['APP_DEBUG'] = $_ENV['APP_DEBUG'] = '0';

require $sharedDir.'/vendor/autoload.php';

// Resolve App classes from the new release before Composer's old class map.
spl_autoload_register(static function (string $class) use ($projectDir): void {
    if (str_starts_with($class, 'App\\')) {
        $file = $projectDir.'/src/'.str_replace('\\', '/', substr($class, 4)).'.php';
        if (is_file($file)) {
            require $file;
        }
    }
}, true, true);

(new Symfony\Component\Dotenv\Dotenv())->bootEnv($sharedDir.'/.env');
$_SERVER['APP_ENV'] = $_ENV['APP_ENV'] = 'prod';
$_SERVER['APP_DEBUG'] = $_ENV['APP_DEBUG'] = '0';

if (!isset($_SERVER['HTTP_AUTHORIZATION']) && isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
    $_SERVER['HTTP_AUTHORIZATION'] = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
}

$kernel = new App\Kernel('prod', false);
$request = Symfony\Component\HttpFoundation\Request::createFromGlobals();
$response = $kernel->handle($request);
$response->send();
$kernel->terminate($request, $response);
