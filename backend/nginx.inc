location ^~ /life-api/ {
    limit_req zone=lc_api burst=30 nodelay;
    limit_req_status 429;
    client_max_body_size 2m;
    proxy_pass http://127.0.0.1:18276/;
}
