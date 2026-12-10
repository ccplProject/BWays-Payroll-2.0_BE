import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity('CNFTRANTYPES')
export class CNFTRANTYPES {
    @PrimaryColumn()
    TRAN_TYPE: number;

    @PrimaryColumn()
    TRAN_SUBTYPE: number;

    @Column({ nullable: true })
    TRAN_SERIES: number;

    @Column({ nullable: true })
    MODULE_NO: number;

    @Column({ type: 'nvarchar', length: 50, nullable: true })
    SHORT_NAME: string;

    @Column({ type: 'nvarchar', length: 100, nullable: true })
    NAME: string;

    @Column({ type: 'nvarchar', length: 200, nullable: true })
    LONG_NAME: string;

    @Column({ nullable: true })
    APPROVAL_REQUIRED: number;

    @Column({ nullable: true })
    APPROVAL_LEVEL: number;

    @Column({ default: 0 })
    STATUS_CODE: number;
}

