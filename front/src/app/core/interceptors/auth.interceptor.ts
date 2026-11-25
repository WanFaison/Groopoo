import { HttpInterceptor, HttpRequest, HttpHandler, HttpInterceptorFn } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { AuthService } from "../services/auth.service";
import { AuthServiceImpl } from "../services/impl/auth.service.impl";
import { environment } from '../../../environments/environment';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
    const authService = inject(AuthServiceImpl);
    const token = authService.getToken();
    if (token && (req.url === environment.APIURL || req.url.startsWith(`${environment.APIURL}/`)) && req.url !== `${environment.APIURL}/login`) {
      const clonedRequest = req.clone({
        headers: req.headers.set('Authorization', `Bearer ${token}`)
      });
      return next(clonedRequest);
    }
  
    return next(req);
};
