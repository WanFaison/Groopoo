export type UserModel = {
    id: number,
    username: string,
    noms:string,
    email: string,
    ecole:number,
    ecoleT: string,
    roles: string[]
}

export type UserDetails = {
    id: number,
    username: string,
    nom: string | null,
    prenom: string | null,
    email: string | null,
    telephone: string | null,
    role: string | null,
    ecoles: number[]
}

export type LogUser ={
    id: number,
    username: string,
    prenom?: string | null,
    nom?: string | null,
    role: any,
    ecole: any,
    ecoleT: any,
    permissions?: string[]
}
